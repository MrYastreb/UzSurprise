// api/atmos-callback.js
// Webhook ATMOS: уведомление о результате списания по счёту комиссии.
// Деньги подтверждает ТОЛЬКО каноническое ядро:
// mark_commission_invoice_paid(p_invoice_id, p_provider, p_external_tx_id, p_amount) -> pay_commission_invoice.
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
  return [
    'paid',
    'partially_paid',
    'partial',
    'success',
    'succeeded',
    'completed',
    'done',
    'confirmed'
  ].includes(normalizedStatus);
}

function isPaymentFailed(body) {
  if (body?.success === false) return true;
  if (body?.status === 0 || body?.status === '0') return true;
  const normalizedStatus = String(
    body?.status ?? body?.state ?? body?.payment_status ?? ''
  )
    .trim()
    .toLowerCase();
  return ['failed', 'error', 'rejected', 'declined', 'cancelled', 'canceled'].includes(
    normalizedStatus
  );
}

function extractInvoiceId(body) {
  return String(
    body?.invoice_id ??
      body?.commission_invoice_id ??
      body?.schedule_id ??
      body?.atmos_schedule_id ??
      body?.order_id ??
      body?.account ??
      body?.payload?.invoice_id ??
      ''
  ).trim();
}

function extractExternalPaymentId(body) {
  return (
    String(
      body?.transaction_id ??
        body?.payment_id ??
        body?.external_payment_id ??
        body?.id ??
        body?.payload?.transaction_id ??
        ''
    ).trim() || null
  );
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

  const body =
    typeof req.body === 'string'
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
    const { data: invoice, error: fetchError } = await supabase
      .from('shop_commission_invoices')
      .select('id, shop_id, total_due, paid_amount, status')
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

    // Идемпотентность: повторный колбэк по закрытому счёту не платит дважды
    if (invoice.status === 'paid' || invoice.status === 'cancelled') {
      return res.status(200).json({
        status: 1,
        message: 'Invoice already closed',
        invoice_id: invoiceId,
        invoice_status: invoice.status
      });
    }

    const remainingDue = Math.max(
      Number(invoice.total_due || 0) - Number(invoice.paid_amount || 0),
      0
    );

    if (incomingAmount !== null) {
      if (incomingAmount <= 0) {
        return res.status(400).json({
          status: 0,
          message: 'Payment amount must be greater than 0'
        });
      }
      if (incomingAmount > remainingDue + 0.01) {
        console.warn('[ATMOS Callback] Amount exceeds remaining invoice due', {
          invoiceId,
          incomingAmount,
          remainingDue
        });
        return res.status(400).json({
          status: 0,
          message: 'Payment amount exceeds remaining invoice balance'
        });
      }
    }

    // Неуспешное списание: денег не касаемся, счёт помечаем failed (если ещё не закрыт)
    if (!isPaymentSuccessful(body)) {
      let nextStatus = invoice.status;
      if (isPaymentFailed(body) && invoice.status !== 'paid') {
        const { data: failedRow } = await supabase
          .from('shop_commission_invoices')
          .update({ status: 'failed' })
          .eq('id', invoiceId)
          .select('status')
          .maybeSingle();
        if (failedRow?.status) {
          nextStatus = failedRow.status;
        }
      }
      console.info('[ATMOS Callback] Non-paid status received', {
        invoiceId,
        rawStatus: body?.status ?? body?.state ?? body?.payment_status ?? null,
        resultingStatus: nextStatus
      });
      return res.status(200).json({
        status: 1,
        message: 'Callback received',
        invoice_id: invoiceId,
        invoice_status: nextStatus
      });
    }

    // ИСПРАВЛЕНО: канонические имена параметров + защита от null-суммы
    const payAmount =
      incomingAmount !== null && incomingAmount > 0
        ? Math.min(incomingAmount, remainingDue)
        : remainingDue;

    const { data: updatedInvoice, error: rpcError } = await supabase.rpc(
      'mark_commission_invoice_paid',
      {
        p_invoice_id: invoiceId,
        p_provider: 'atmos',
        p_external_tx_id: externalPaymentId,
        p_amount: payAmount
      }
    );
    if (rpcError) {
      console.error('[ATMOS Callback] RPC mark_commission_invoice_paid error:', rpcError.message);
      return res.status(500).json({
        status: 0,
        message: 'Failed to update commission invoice'
      });
    }

    console.info('[ATMOS Callback] Invoice updated', {
      invoiceId,
      externalPaymentId,
      paidAmount: updatedInvoice?.paid_amount,
      status: updatedInvoice?.status
    });

    return res.status(200).json({
      status: 1,
      message: 'Успешно',
      invoice_id: invoiceId,
      paid_amount: updatedInvoice?.paid_amount,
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