// src/utils/balance.js
import { supabase } from './supabaseClient';

// Получение баланса магазина
export async function fetchShopBalance(shopId) {
  const { data, error } = await supabase
    .from('shop_wallets')
    .select('balance')
    .eq('shop_id', shopId)
    .single();

  if (error && !data) {
    console.error('Ошибка загрузки баланса магазина:', error);
    return 0;
  }
  return data?.balance ?? 0;
}

// ✅ Получение баланса пользователя
export async function fetchUserBalance(userId) {
  const { data, error } = await supabase
    .from('user_wallets')
    .select('balance')
    .eq('user_id', userId)
    .single();

  if (error && !data) {
    console.error('Ошибка загрузки баланса пользователя:', error);
    return 0;
  }
  return data?.balance ?? 0;
}

// ✅ Получение баланса платформы
export async function fetchPlatformBalance() {
  const { data, error } = await supabase
    .from('platform_wallet')
    .select('balance')
    .limit(1)
    .single();

  if (error && !data) {
    console.error('Ошибка загрузки баланса платформы:', error);
    return 0;
  }
  return data?.balance ?? 0;
}

// ✅ Подписка на изменения баланса магазина в реальном времени
export function subscribeToShopBalance(shopId, callback) {
  const channel = supabase
    .channel(`shop_balance:${shopId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'shop_wallets',
        filter: `shop_id=eq.${shopId}`
      },
      (payload) => {
        console.log('🔄 Баланс магазина изменён:', payload.new.balance);
        callback(payload.new.balance);
      }
    )
    .subscribe();

  return channel;
}

// ✅ Подписка на изменения баланса пользователя в реальном времени
export function subscribeToUserBalance(userId, callback) {
  const channel = supabase
    .channel(`user_balance:${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'user_wallets',
        filter: `user_id=eq.${userId}`
      },
      (payload) => {
        console.log('🔄 Баланс пользователя изменён:', payload.new.balance);
        callback(payload.new.balance);
      }
    )
    .subscribe();

  return channel;
}

// ✅ Подписка на изменения баланса платформы в реальном времени
export function subscribeToPlatformBalance(callback) {
  const channel = supabase
    .channel('platform_balance')
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'platform_wallet'
      },
      (payload) => {
        console.log('🔄 Баланс платформы изменён:', payload.new.balance);
        callback(payload.new.balance);
      }
    )
    .subscribe();

  return channel;
}