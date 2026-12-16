// api/cron/settle-daily-invoices.js
// Ежедневное settlement-окно (Vercel Cron, vercel.json: 0 19 * * * UTC = 00:00 Ташкента):
//   1) выставить счета по всему невыставленному долгу (идемпотентно);
//   2) пакетно списать живые счета (pending / partially_paid / overdue);
//   3) просрочка > 2 дней -> status = overdue + скрытие витрины.
// Деньги двигает ТОЛЬКО ядро pay_commission_invoice; крон не трогает platform_wallet напрямую.
import { createClient } from '@supabase/supabase-js';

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
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      ok: false,
      error: 'Не заданы SUPABASE_URL / VITE_SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY'
    });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false }
  });

  const report = { invoiced: [], charged: null, overdue: [], errors: [] };

  // 1) Выставить счета по всему невыставленному долгу (все периоды, идемпотентно)
  try {
    const { data, error } = await supabase.rpc('auto_invoice_daily');
    if (error) {
      report.errors.push(`auto_invoice_daily: ${error.message}`);
    } else {
      report.invoiced = Array.isArray(data) ? data : [];
    }
  } catch (err) {
    report.errors.push(`auto_invoice_daily: ${err.message}`);
  }

  // 2) Пакетное списание живых счетов через единое платёжное ядро
  try {
    const baseUrl = getBaseUrl(req);
    const chargeRes = await fetch(`${baseUrl}/api/atmos/charge-invoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.CHARGE_API_SECRET
          ? { 'x-charge-secret': process.env.CHARGE_API_SECRET }
          : {})
      },
      body: JSON.stringify({})
    });
    const chargeData = await chargeRes.json().catch(() => ({}));
    report.charged = {
      httpStatus: chargeRes.status,
      status: chargeData?.status ?? 0,
      mode: chargeData?.mode ?? null,
      processed: chargeData?.processed ?? 0,
      results: Array.isArray(chargeData?.results) ? chargeData.results : []
    };
    if (!chargeRes.ok || chargeData?.status === 0) {
      report.errors.push(`charge-invoice: HTTP ${chargeRes.status} ${chargeData?.message || ''}`);
    }
  } catch (err) {
    report.errors.push(`charge-invoice: ${err.message}`);
  }

  // 3) Просрочка: счета старше 2 дней -> overdue + скрытие витрины
  try {
    const { data, error } = await supabase.rpc('mark_invoices_overdue', { p_days: 2 });
    if (error) {
      report.errors.push(`mark_invoices_overdue: ${error.message}`);
    } else {
      report.overdue = Array.isArray(data) ? data : [];
    }
  } catch (err) {
    report.errors.push(`mark_invoices_overdue: ${err.message}`);
  }

  return res.status(200).json({ ok: report.errors.length === 0, report });
}