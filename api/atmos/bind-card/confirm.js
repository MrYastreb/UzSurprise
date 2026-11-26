// api/atmos/bind-card/confirm.js
import {
  atmosPost,
  getAuthenticatedUser,
  getServiceSupabase,
  parseJsonBody,
  verifyShopOwner
} from '../_client.js';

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
  const transactionId = body.transaction_id;
  const otp = String(body.otp || '').trim();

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

    const { httpOk, data } = await atmosPost('/partner/bind-card/confirm', {
      transaction_id: transactionId,
      otp
    });

    const code = data?.result?.code;
    const cardToken = data?.data?.card_token;
    const cardMask = data?.data?.pan || null;

    if (!httpOk || code !== 'OK' || !cardToken) {
      return res.status(400).json({
        ok: false,
        error: data?.result?.description || data?.message || 'ATMOS bind-card confirm failed',
        code: code || null
      });
    }

    const { error: updateError } = await serviceSupabase
      .from('shops')
      .update({
        atmos_card_token: cardToken,
        atmos_card_mask: cardMask
      })
      .eq('id', shopId);

    if (updateError) {
      console.error('[ATMOS bind-card/confirm] DB update error:', updateError.message);
      return res.status(500).json({ ok: false, error: 'Failed to save bound card to shop' });
    }

    return res.status(200).json({
      ok: true,
      card_mask: cardMask,
      card_id: data?.data?.card_id || null
    });
  } catch (err) {
    console.error('[ATMOS bind-card/confirm] Error:', err?.message || err);
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
}