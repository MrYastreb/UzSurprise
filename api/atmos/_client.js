// api/atmos/_client.js
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const atmosBaseUrl = (process.env.ATMOS_API_URL || 'https://apigw.atmos.uz').replace(/\/+$/, '');
const atmosConsumerKey = process.env.ATMOS_CONSUMER_KEY;
const atmosConsumerSecret = process.env.ATMOS_CONSUMER_SECRET;

let cachedToken = null;
let tokenExpiresAt = 0;

export function getServiceSupabase() {
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export async function getAuthenticatedUser(req) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { user: null, error: 'Missing Bearer token' };
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return { user: null, error: 'Missing Supabase anon configuration' };
  }

  const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data, error } = await anonClient.auth.getUser(token);
  if (error || !data?.user) {
    return { user: null, error: 'Invalid or expired session token' };
  }

  return { user: data.user, error: null };
}

export async function verifyShopOwner(serviceSupabase, shopId, userId) {
  if (!shopId) {
    return { shop: null, error: 'Missing shop_id' };
  }
  const { data: shop, error } = await serviceSupabase
    .from('shops')
    .select('id, owner_id, name, atmos_card_mask')
    .eq('id', shopId)
    .maybeSingle();

  if (error || !shop) {
    return { shop: null, error: 'Shop not found' };
  }
  if (shop.owner_id !== userId) {
    return { shop: null, error: 'Forbidden: you do not own this shop' };
  }

  return { shop, error: null };
}

export async function getAtmosAccessToken() {
  const now = Date.now();
  if (cachedToken && now < tokenExpiresAt - 30_000) {
    return cachedToken;
  }

  if (!atmosConsumerKey || !atmosConsumerSecret) {
    throw new Error('Missing ATMOS_CONSUMER_KEY or ATMOS_CONSUMER_SECRET');
  }

  const basicAuth = Buffer.from(`${atmosConsumerKey}:${atmosConsumerSecret}`, 'utf8').toString('base64');
  const response = await fetch(`${atmosBaseUrl}/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${basicAuth}`
    },
    body: 'grant_type=client_credentials'
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.access_token) {
    throw new Error(payload?.error_description || payload?.message || 'Failed to obtain ATMOS access_token');
  }

  const expiresInSec = Number(payload.expires_in || 3600);
  cachedToken = payload.access_token;
  tokenExpiresAt = now + expiresInSec * 1000;

  return cachedToken;
}

export async function atmosPost(path, body) {
  const accessToken = await getAtmosAccessToken();
  const response = await fetch(`${atmosBaseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify(body)
  });

  const data = await response.json().catch(() => ({}));
  return { httpOk: response.ok, status: response.status, data };
}

export function normalizeExpiryYYmm(rawExpiry) {
  const digits = String(rawExpiry || '').replace(/\D/g, '');
  if (digits.length !== 4) return null;

  // Если пришло MMYY (например, "0228"), переводим в YYmm ("2802")
  const firstTwo = Number(digits.slice(0, 2));
  if (firstTwo >= 1 && firstTwo <= 12) {
    const mm = digits.slice(0, 2);
    const yy = digits.slice(2, 4);
    return `${yy}${mm}`;
  }

  // Иначе считаем, что уже передано в формате YYmm (например, "2802")
  return digits;
}

export function parseJsonBody(req) {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return req.body && typeof req.body === 'object' ? req.body : null;
}