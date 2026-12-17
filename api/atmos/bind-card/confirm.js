// api/atmos/bind-card/confirm.js
import {
  atmosPost,
  getAuthenticatedUser,
  getServiceSupabase,
  normalizeExpiryYYmm,
  parseJsonBody,
  verifyShopOwner
} from '../_client.js';

function isMockMode() {
  const val = (process.env.ATMOS_MOCK_MODE || 'true').toLowerCase().trim();
  return val === 'true' || val === '1' || val === 'yes';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed. Use POST' });
  }
  const { user, error: authError } = await getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ ok: false, error: authError || 'Unauthorized' });
  }
  const body = parseJsonBody(req);
  if (!body) {
    return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
  }
  const shopId = String(body.shop_id || '').trim();
  // переходные алиасы: кабинет может слать session_id/code вместо transaction_id/otp
  const transactionId = body.transaction_id ?? body.session_id ?? null;
  const otp = String(body.otp || body.code || '').trim();
  const expiry = normalizeExpiryYYmm(body.expiry); // опционально
  if (!shopId || transactionId === undefined || transactionId === null || !otp) {
    return res.status(400).json({
      ok: false,
      error: 'Provide shop_id, transaction_id, and otp'
    });
  }
  try {
    const serviceSupabase = getServiceSupabase();
    const { shop, error: shopError } = await verifyShopOwner(serviceSupabase, shopId, user.id);
    if (!shop) {
      return res.status(shopError?.startsWith('Forbidden') ? 403 : 400).json({
        ok: false,
        error: shopError
      });
    }

    let cardToken = null;
    let cardMask = null;
    let cardId = null;

    if (isMockMode()) {
      cardToken = `mock_card_${shopId.slice(0, 8)}_${Date.now()}`;
      cardMask = '0000 00** **** 0000';
    } else {
      const { httpOk, data } = await atmosPost('/partner/bind-card/confirm', {
        transaction_id: transactionId,
        otp
      });
      const code = data?.result?.code;
      cardToken = data?.data?.card_token || data?.card_token || null;
      cardMask =
        data?.data?.pan || data?.data?.masked_pan || data?.data?.card_masked_pan || null;
      cardId = data?.data?.card_id || null;
      if (!httpOk || code !== 'OK' || !cardToken) {
        return res.status(400).json({
          ok: false,
          error: data?.result?.description || data?.message || 'ATMOS bind-card confirm failed',
          code: code || null
        });
      }
    }

    // 1) Деактивация старых токенов владельца: активна только одна карта (C.2.3)
    const { error: deactivateError } = await serviceSupabase
      .from('atmos_card_tokens')
      .update({ is_default: false })
      .eq('user_id', shop.owner_id);
    if (deactivateError) {
      console.warn('[ATMOS bind-card/confirm] deactivate old tokens:', deactivateError.message);
    }

    // 2) Токен ТОЛЬКО в защищённой таблице atmos_card_tokens (B.1), не в shops
    const { error: insertError } = await serviceSupabase
      .from('atmos_card_tokens')
      .insert([
        {
          user_id: shop.owner_id,
          card_id: cardToken,
          card_masked_pan: cardMask,
          expiry: expiry || null,
          is_default: true
        }
      ]);
    if (insertError) {
      console.error('[ATMOS bind-card/confirm] token insert error:', insertError.message);
      return res.status(500).json({ ok: false, error: 'Failed to save card token' });
    }

    // 3) В shops — только маска для отображения владельцу; токен из колонки убираем
    const { error: updateError } = await serviceSupabase
      .from('shops')
      .update({ atmos_card_mask: cardMask, atmos_card_token: null })
      .eq('id', shopId);
    if (updateError) {
      console.error('[ATMOS bind-card/confirm] mask update error:', updateError.message);
      return res.status(500).json({ ok: false, error: 'Failed to save card mask to shop' });
    }

    return res.status(200).json({
      ok: true,
      mock: isMockMode(),
      card_mask: cardMask,
      card_id: cardId
    });
  } catch (err) {
    console.error('[ATMOS bind-card/confirm] Error:', err?.message || err);
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
}