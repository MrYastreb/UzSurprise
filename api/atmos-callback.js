// api/atmos-callback.js
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const callbackSecret = process.env.ATMOS_CALLBACK_SECRET;

function extractToken(req, body) {
  const headerToken =
    req.headers['x-atmos-secret'] ||
    req.headers['x-callback-token'] ||
    req.headers['x-api-key'] ||
    '';

  const authHeader = req.headers['authorization'] || '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  const bodyToken =
    body?.secret ||
    body?.token ||
    body?.api_key ||
    '';

  return String(headerToken || bearerToken || bodyToken || '').trim();
}

function isPaymentSuccessful(body) {
  if (typeof body?.success === 'boolean') return body.success;
  if (body?.status === 1 || body?.status === '1') return true;

  const normalizedStatus = String(
    body?.status ?? body?.state ?? body?.payment_status ?? ''
  )
    .trim()
    .toLowerCase();

  return ['paid', 'success', 'succeeded', 'completed', 'done', 'confirmed'].includes(
    normalizedStatus
  );
}

function extractInvoiceId(body) {
  return String(
    body?.invoice_id ??
      body?.commission_invoice_id ??
      body?.order_id ??
      body?.account ??
      body?.payload?.invoice_id ??
      ''
  ).trim();
}

function extractExternalPaymentId(body) {
  return String(
    body?.transaction_id ??
      body?.payment_id ??
      body?.external_payment_id ??
      body?.id ??
      body?.payload?.transaction_id ??
      ''
  ).trim() || null;
}

function extractAmount(body) {
  const raw =
    body?.amount ??
    body?.paid_amount ??
    body?.sum ??
    body?.payload?.amount ??
    null;

  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : NaN;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      status: 0,
      message: 'Method Not Allowed. Use POST'
    });
  }

  if (!supabaseUrl || !supabaseServiceKey) {
    console.error('[ATMOS Callback] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    return res.status(500).json({
      status: 0,
      message: 'Server configuration error'
    });
  }

  const body = typeof req.body === 'string'
    ? (() => {
        try {
          return JSON.parse(req.body);
        } catch {
          return null;
        }
      })()
    : req.body;

  if (!body || typeof body !== 'object') {
    return res.status(400).json({
      status: 0,
      message: 'Invalid JSON payload'
    });
  }

  // Проверка секрета/токена коллбэка (если задан ATMOS_CALLBACK_SECRET)
  if (callbackSecret) {
    const providedToken = extractToken(req, body);
    if (!providedToken || providedToken !== callbackSecret) {
      console.warn('[ATMOS Callback] Unauthorized callback attempt');
      return res.status(401).json({
        status: 0,
        message: 'Unauthorized'
      });
    }
  }

  const invoiceId = extractInvoiceId(body);
  if (!invoiceId) {
    return res.status(400).json({
      status: 0,
      message: 'Missing invoice_id'
    });
  }

  const externalPaymentId = extractExternalPaymentId(body);
  const incomingAmount = extractAmount(body);

  if (Number.isNaN(incomingAmount)) {
    return res.status(400).json({
      status: 0,
      message: 'Invalid amount format'
    });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  try {
    // Проверяем существование счёта и при необходимости сверяем сумму
    const { data: invoice, error: fetchError } = await supabase
      .from('commission_invoices')
      .select('id, amount, status')
      .eq('id', invoiceId)
      .maybeSingle();

    if (fetchError) {
      console.error('[ATMOS Callback] Error fetching invoice:', fetchError.message);
      return res.status(500).json({
        status: 0,
        message: 'Database error while reading invoice'
      });
    }

    if (!invoice) {
      return res.status(404).json({
        status: 0,
        message: 'Invoice not found'
      });
    }

    // Если ATMOS передаёт сумму (в сумах или тийинах — здесь сравниваем напрямую, при необходимости скорректируете)
    if (incomingAmount !== null) {
      const expectedAmount = Number(invoice.amount);
      if (Math.abs(incomingAmount - expectedAmount) > 0.01) {
        console.warn('[ATMOS Callback] Amount mismatch', {
          invoiceId,
          incomingAmount,
          expectedAmount
        });
        return res.status(400).json({
          status: 0,
          message: 'Payment amount does not match invoice amount'
        });
      }
    }

    // Если коллбэк не об успешной оплате — подтверждаем получение без закрытия счёта
    if (!isPaymentSuccessful(body)) {
      console.info('[ATMOS Callback] Non-paid status received', {
        invoiceId,
        status: body?.status ?? body?.state ?? null
      });
      return res.status(200).json({
        status: 1,
        message: 'Callback received',
        invoice_id: invoiceId,
        invoice_status: invoice.status
      });
    }

    // Идемпотентно закрываем счёт через SQL-функцию в Supabase
    const { data: updatedInvoice, error: rpcError } = await supabase.rpc(
      'mark_commission_invoice_paid',
      {
        p_invoice_id: invoiceId,
        p_external_payment_id: externalPaymentId,
        p_payment_provider: 'atmos'
      }
    );

    if (rpcError) {
      console.error('[ATMOS Callback] RPC mark_commission_invoice_paid error:', rpcError.message);
      return res.status(500).json({
        status: 0,
        message: 'Failed to mark invoice as paid'
      });
    }

    console.info('[ATMOS Callback] Invoice marked as paid', {
      invoiceId,
      externalPaymentId,
      status: updatedInvoice?.status
    });

    return res.status(200).json({
      status: 1,
      message: 'Успешно',
      invoice_id: invoiceId,
      invoice_status: updatedInvoice?.status || 'paid'
    });
  } catch (err) {
    console.error('[ATMOS Callback] Unexpected error:', err?.message || err);
    return res.status(500).json({
      status: 0,
      message: 'Internal server error'
    });
  }
}