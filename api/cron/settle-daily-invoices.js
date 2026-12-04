// api/cron/settle-daily-invoices.js
import { createClient } from '@supabase/supabase-js';

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

function getTashkentDayBounds(now = new Date()) {
  const tashkentNow = new Date(now.getTime() + TASHKENT_OFFSET_MS);
  const year = tashkentNow.getUTCFullYear();
  const month = tashkentNow.getUTCMonth();
  const day = tashkentNow.getUTCDate();

  const startUtc = new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - TASHKENT_OFFSET_MS);
  const endUtc = new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - TASHKENT_OFFSET_MS);

  return {
    startIso: startUtc.toISOString(),
    endIso: endUtc.toISOString(),
    startMs: startUtc.getTime(),
    endMs: endUtc.getTime()
  };
}

function getBaseUrl(req) {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return host ? `${proto}://${host}` : 'http://localhost:3000';
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      error: 'Не заданы SUPABASE_URL / VITE_SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY'
    });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false }
  });

  try {
    const { startIso, endIso, startMs, endMs } = getTashkentDayBounds(new Date());

    const { data: shops, error: shopsError } = await supabase
      .from('shops')
      .select('id, name');

    if (shopsError) {
      throw new Error(`Ошибка загрузки магазинов: ${shopsError.message}`);
    }

    const { data: orders, error: ordersError } = await supabase
      .from('orders')
      .select('id, shop_id, total_amount, status, order_status, created_at, completed_at, commission_invoice_id')
      .gte('created_at', new Date(startMs - 2 * 24 * 60 * 60 * 1000).toISOString());

    if (ordersError) {
      throw new Error(`Ошибка загрузки заказов: ${ordersError.message}`);
    }

    const { data: invoices, error: invoicesError } = await supabase
      .from('shop_commission_invoices')
      .select('id, shop_id, total_due, paid_amount, status, created_at');

    if (invoicesError) {
      throw new Error(`Ошибка загрузки счетов: ${invoicesError.message}`);
    }

    const invoiceMap = new Map((invoices || []).map((inv) => [inv.id, inv]));

    const completedTodayOrders = (orders || []).filter((o) => {
      const done = o.status === 'completed' || o.order_status === 'completed';
      if (!done) return false;
      const effectiveDate = o.completed_at || o.created_at;
      const ms = new Date(effectiveDate).getTime();
      return !Number.isNaN(ms) && ms >= startMs && ms <= endMs;
    });

    const baseUrl = getBaseUrl(req);
    const results = [];

    for (const shop of shops || []) {
      const shopOrders = completedTodayOrders.filter((o) => o.shop_id === shop.id);
      if (shopOrders.length === 0) continue;

      const unpaidOrders = shopOrders.filter((o) => {
        if (!o.commission_invoice_id) return true;
        const inv = invoiceMap.get(o.commission_invoice_id);
        return !inv || inv.status !== 'paid';
      });

      const unpaidSales = unpaidOrders.reduce(
        (sum, o) => sum + (parseFloat(o.total_amount) || 0),
        0
      );
      const expectedDebt = unpaidSales > 0 ? Math.round(unpaidSales * 0.05 * 100) / 100 : 0;

      const existingPending = (invoices || []).find(
        (inv) => inv.shop_id === shop.id && inv.status === 'pending'
      );

      if (expectedDebt <= 0 && !existingPending) {
        results.push({ shopId: shop.id, shopName: shop.name, status: 'already_settled' });
        continue;
      }

      let invoiceId = existingPending?.id;
      let commissionAmount = parseFloat(existingPending?.total_due) || expectedDebt;

      if (!invoiceId) {
        const { data: createdInvoice, error: createErr } = await supabase.rpc(
          'create_commission_invoice',
          { p_shop_id: shop.id }
        );

        if (createErr) {
          results.push({
            shopId: shop.id,
            shopName: shop.name,
            status: 'error',
            error: createErr.message
          });
          continue;
        }

        const record = Array.isArray(createdInvoice) ? createdInvoice[0] : createdInvoice;
        invoiceId = record?.id;
        commissionAmount = parseFloat(record?.total_due ?? record?.amount) || commissionAmount;
      }

      if (!invoiceId) {
        results.push({
          shopId: shop.id,
          shopName: shop.name,
          status: 'error',
          error: 'Не получен ID счёта'
        });
        continue;
      }

      const { data: beforeWallet } = await supabase
        .from('platform_wallet')
        .select('id, balance')
        .maybeSingle();
      const beforeBalance = parseFloat(beforeWallet?.balance) || 0;

      const chargeRes = await fetch(`${baseUrl}/api/atmos/charge-invoice`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cronSecret ? { Authorization: `Bearer ${cronSecret}` } : {})
        },
        body: JSON.stringify({ invoice_id: invoiceId })
      });

      const chargeData = await chargeRes.json().catch(() => ({}));
      if (!chargeRes.ok || chargeData?.status === 0 || chargeData?.error) {
        results.push({
          shopId: shop.id,
          shopName: shop.name,
          invoiceId,
          status: 'payment_failed',
          error: chargeData?.message || chargeData?.error || `HTTP ${chargeRes.status}`
        });
        continue;
      }

      const paidAmt = parseFloat(chargeData?.paid_amount ?? chargeData?.amount) || commissionAmount;

      const { data: afterWallet } = await supabase
        .from('platform_wallet')
        .select('id, balance')
        .maybeSingle();
      const afterBalance = parseFloat(afterWallet?.balance) || beforeBalance;

      if (paidAmt > 0 && afterBalance <= beforeBalance) {
        const nextBalance = Math.round((beforeBalance + paidAmt) * 100) / 100;
        if (beforeWallet?.id) {
          await supabase
            .from('platform_wallet')
            .update({ balance: nextBalance })
            .eq('id', beforeWallet.id);
        }
      }

      results.push({
        shopId: shop.id,
        shopName: shop.name,
        invoiceId,
        paidAmount: paidAmt,
        status: 'paid'
      });
    }

    return res.status(200).json({
      ok: true,
      tashkentWindow: { startIso, endIso },
      results
    });
  } catch (err) {
    console.error('Cron settle-daily-invoices error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
}