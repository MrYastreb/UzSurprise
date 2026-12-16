// api/atmos/charge-invoice.js
import { getServiceSupabase, atmosPost, parseJsonBody } from './_client.js';

function isMockMode() {
  const val = (process.env.ATMOS_MOCK_MODE || 'true').toLowerCase().trim();
  return val === 'true' || val === '1' || val === 'yes';
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function isAtmosOk(payload) {
  return (
    payload?.result?.code === 'OK' ||
    payload?.result?.code === 0 ||
    payload?.status === 1
  );
}

async function getCardTokenForShop(supabase, shop) {
  // Основной источник: atmos_card_tokens по owner_id магазина (приоритет is_default = true)
  if (shop?.owner_id) {
    const { data: tokens, error } = await supabase
      .from('atmos_card_tokens')
      .select('id, user_id, card_id, card_masked_pan, expiry, is_default, created_at')
      .eq('user_id', shop.owner_id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1);
    if (!error && tokens && tokens.length > 0 && tokens[0].card_id) {
      return {
        source: 'atmos_card_tokens',
        cardToken: String(tokens[0].card_id).trim(),
        cardMaskedPan: tokens[0].card_masked_pan || null,
      };
    }
  }
  // Запасной вариант: колонка atmos_card_token в таблице shops
  if (shop?.atmos_card_token && String(shop.atmos_card_token).trim() !== '') {
    return {
      source: 'shops.atmos_card_token',
      cardToken: String(shop.atmos_card_token).trim(),
      cardMaskedPan: shop.atmos_card_mask || null,
    };
  }
  return null;
}

async function chargeViaAtmosLive({ amountTiyn, accountId, cardToken }) {
  const storeIdRaw = process.env.ATMOS_STORE_ID;
  if (!storeIdRaw) {
    throw new Error('Missing ATMOS_STORE_ID');
  }
  const storeId = isNaN(Number(storeIdRaw)) ? storeIdRaw : Number(storeIdRaw);
  const terminalIdRaw = process.env.ATMOS_TERMINAL_ID;

  // 1. Создание транзакции (/merchant/pay/create)
  const createPayload = {
    amount: amountTiyn,
    account: String(accountId),
    store_id: storeId,
    lang: 'ru',
  };
  if (terminalIdRaw) {
    createPayload.terminal_id = isNaN(Number(terminalIdRaw))
      ? terminalIdRaw
      : Number(terminalIdRaw);
  }
  const createRes = await atmosPost('/merchant/pay/create', createPayload);
  const transactionId = createRes.data?.transaction_id;
  if (!createRes.httpOk || !isAtmosOk(createRes.data) || !transactionId) {
    throw new Error(`ATMOS pay/create failed: ${JSON.stringify(createRes.data)}`);
  }

  // 2. Пред-подтверждение по токену карты (/merchant/pay/pre-apply)
  const preApplyRes = await atmosPost('/merchant/pay/pre-apply', {
    card_token: cardToken,
    store_id: storeId,
    transaction_id: transactionId,
  });
  if (!preApplyRes.httpOk || !isAtmosOk(preApplyRes.data)) {
    throw new Error(`ATMOS pay/pre-apply failed: ${JSON.stringify(preApplyRes.data)}`);
  }

  // 3. Подтверждение транзакции (/merchant/pay/apply), для card_token otp = "111111"
  const applyRes = await atmosPost('/merchant/pay/apply', {
    transaction_id: transactionId,
    otp: '111111',
    store_id: storeId,
  });
  if (!applyRes.httpOk || !isAtmosOk(applyRes.data)) {
    throw new Error(`ATMOS pay/apply failed: ${JSON.stringify(applyRes.data)}`);
  }

  const externalTxId =
    applyRes.data?.store_transaction?.success_trans_id ||
    applyRes.data?.store_transaction?.trans_id ||
    String(transactionId);

  return {
    transactionId: String(externalTxId),
    raw: applyRes.data,
  };
}

async function chargeSingleInvoice(supabase, invoice, { mockMode, simulateError = false }) {
  const totalDue = roundMoney(invoice.total_due || 0);
  const paidAmount = roundMoney(invoice.paid_amount || 0);
  const remainingDue = roundMoney(totalDue - paidAmount);

  if (invoice.status === 'paid' || remainingDue <= 0) {
    return {
      invoice_id: invoice.id,
      status: 'skipped',
      reason: 'Invoice already paid or remaining balance is 0',
      remaining_due: remainingDue,
    };
  }

  const { data: shop, error: shopError } = await supabase
    .from('shops')
    .select('id, name, owner_id, commission_debt, atmos_card_token, atmos_card_mask')
    .eq('id', invoice.shop_id)
    .single();
  if (shopError || !shop) {
    throw new Error(`Shop not found for invoice ${invoice.id}: ${shopError?.message || ''}`);
  }

  const cardInfo = await getCardTokenForShop(supabase, shop);
  if (!cardInfo && !mockMode) {
    return {
      invoice_id: invoice.id,
      shop_id: shop.id,
      status: 'failed',
      reason: 'No active ATMOS card token found for shop owner',
    };
  }

  if (simulateError) {
    return {
      invoice_id: invoice.id,
      shop_id: shop.id,
      status: 'failed',
      mode: mockMode ? 'mock' : 'live',
      reason: 'Simulated ATMOS charge error (simulate_error=true)',
      amount: remainingDue,
    };
  }

  const amountTiyn = Math.round(remainingDue * 100);
  let externalTransactionId;
  let gatewayMeta = {};

  if (mockMode) {
    externalTransactionId = `mock_tx_${invoice.id.slice(0, 8)}_${Date.now()}`;
    gatewayMeta = {
      mock: true,
      card_token_used: cardInfo?.cardToken || 'MOCK_CARD_TOKEN',
      card_source: cardInfo?.source || 'mock_fallback',
      amount_tiyn: amountTiyn,
    };
  } else {
    const liveResult = await chargeViaAtmosLive({
      amountTiyn,
      accountId: invoice.id,
      cardToken: cardInfo.cardToken,
    });
    externalTransactionId = liveResult.transactionId;
    gatewayMeta = {
      mock: false,
      card_source: cardInfo.source,
      amount_tiyn: amountTiyn,
      atmos_transaction_id: externalTransactionId,
    };
  }

  const { data: rpcResult, error: rpcError } = await supabase.rpc('mark_commission_invoice_paid', {
    p_invoice_id: invoice.id,
    p_provider: 'atmos',
    p_external_tx_id: externalTransactionId,
    p_amount: remainingDue,
  });
  if (rpcError) {
    throw new Error(`mark_commission_invoice_paid failed: ${rpcError.message}`);
  }

  return {
    invoice_id: invoice.id,
    shop_id: shop.id,
    shop_name: shop.name,
    status: 'charged',
    mode: mockMode ? 'mock' : 'live',
    charged_amount: remainingDue,
    external_transaction_id: externalTransactionId,
    gateway: gatewayMeta,
    rpc_result: rpcResult,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 0, message: 'Method not allowed. Use POST.' });
  }

  const requiredSecret = process.env.CHARGE_API_SECRET;
  if (requiredSecret) {
    const providedSecret =
      req.headers['x-charge-secret'] ||
      req.headers['authorization']?.replace(/^Bearer\s+/i, '');
    if (providedSecret !== requiredSecret) {
      return res.status(401).json({ status: 0, message: 'Unauthorized' });
    }
  }

  try {
    const supabase = getServiceSupabase();
    const body = parseJsonBody(req) || {};
    const mockMode = typeof body.mock === 'boolean' ? body.mock : isMockMode();
    const simulateError = Boolean(body.simulate_error);

    if (body.invoice_id) {
      const { data: invoice, error } = await supabase
        .from('shop_commission_invoices')
        .select('*')
        .eq('id', body.invoice_id)
        .single();
      if (error || !invoice) {
        return res.status(404).json({
          status: 0,
          message: 'Commission invoice not found',
          invoice_id: body.invoice_id,
        });
      }
      const result = await chargeSingleInvoice(supabase, invoice, { mockMode, simulateError });
      const httpStatus = result.status === 'failed' ? 400 : 200;
      return res.status(httpStatus).json({
        status: result.status === 'failed' ? 0 : 1,
        mode: mockMode ? 'mock' : 'live',
        result,
      });
    }

    // ИСПРАВЛЕНО: просроченные счета тоже догоняются пакетным списанием
    const { data: invoices, error: listError } = await supabase
      .from('shop_commission_invoices')
      .select('*')
      .in('status', ['pending', 'partially_paid', 'overdue'])
      .order('created_at', { ascending: true })
      .limit(50);
    if (listError) {
      throw new Error(`Failed to load pending invoices: ${listError.message}`);
    }

    const results = [];
    for (const inv of invoices || []) {
      try {
        const itemResult = await chargeSingleInvoice(supabase, inv, { mockMode, simulateError });
        results.push(itemResult);
      } catch (itemErr) {
        results.push({
          invoice_id: inv.id,
          status: 'error',
          message: itemErr.message,
        });
      }
    }

    return res.status(200).json({
      status: 1,
      mode: mockMode ? 'mock' : 'live',
      processed: results.length,
      results,
    });
  } catch (err) {
    console.error('[ATMOS Charge Invoice Error]:', err);
    return res.status(500).json({
      status: 0,
      message: err.message || 'Internal server error',
    });
  }
}