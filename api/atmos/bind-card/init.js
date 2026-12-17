// api/atmos/bind-card/init.js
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
  const cardNumber = String(body.card_number || '').replace(/\D/g, '');
  const expiry = normalizeExpiryYYmm(body.expiry);
  if (!shopId || cardNumber.length !== 16 || !expiry) {
    return res.status(400).json({
      ok: false,
      error: 'Provide valid shop_id, 16-digit card_number, and expiry (YYmm or MM/YY)'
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

    // Mock-контур: без обращения к ATMOS, контракт ответа сохранён для кабинета
    if (isMockMode()) {
      return res.status(200).json({
        ok: true,
        mock: true,
        transaction_id: `mock_bind_${shopId.slice(0, 8)}_${Date.now()}`,
        phone: null
      });
    }

    const { httpOk, data } = await atmosPost('/partner/bind-card/init', {
      card_number: cardNumber,
      expiry
    });
    const code = data?.result?.code;
    if (!httpOk || code !== 'OK' || !data?.transaction_id) {
      return res.status(400).json({
        ok: false,
        error: data?.result?.description || data?.message || 'ATMOS bind-card init failed',
        code: code || null
      });
    }
    return res.status(200).json({
      ok: true,
      transaction_id: data.transaction_id,
      phone: data.phone || null
    });
  } catch (err) {
    console.error('[ATMOS bind-card/init] Error:', err?.message || err);
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  }
}