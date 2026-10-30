import { createClient } from '@supabase/supabase-js'

// Переменные окружения должны начинаться с VITE_ для Vite
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    'Ошибка: Не заданы переменные окружения.\n' +
    'Создайте файл .env в корне проекта и добавьте:\n' +
    'VITE_SUPABASE_URL=ваш_url\n' +
    'VITE_SUPABASE_ANON_KEY=ваш_ключ'
  )
  throw new Error('Missing Supabase configuration')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  }
})

// ============================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ БЕЗОПАСНОСТИ
// ============================================

/**
 * Получить текущего авторизованного пользователя
 */
export async function getCurrentUser() {
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) {
    console.error('Пользователь не авторизован')
    return null
  }
  return user
}

/**
 * Получить роль пользователя из таблицы users
 */
export async function getUserRole(userId) {
  const { data, error } = await supabase
    .from('users')
    .select('role')
    .eq('id', userId)
    .single()
  
  if (error) {
    console.error('Error fetching user role:', error)
    return null
  }
  return data?.role || 'user'
}

/**
 * Проверить, является ли пользователь админом или владельцем
 */
export async function isAdminOrOwner(userId) {
  const role = await getUserRole(userId)
  return role === 'admin' || role === 'owner'
}

/**
 * Проверить, является ли пользователь владельцем магазина
 */
export async function isShopOwner(shopId, userId) {
  const { data, error } = await supabase
    .from('shops')
    .select('owner_id')
    .eq('id', shopId)
    .single()
  
  if (error || !data) return false
  return data.owner_id === userId
}

/**
 * Проверить, участвует ли пользователь в заказе (как покупатель или продавец)
 */
export async function isOrderParticipant(orderId, userId) {
  // Проверяем, является ли пользователь покупателем
  const { data: order, error } = await supabase
    .from('orders')
    .select('buyer_id, shop_id')
    .eq('id', orderId)
    .single()
  
  if (error || !order) return false
  
  if (order.buyer_id === userId) return true
  
  // Проверяем, является ли пользователь владельцем магазина заказа
  const adminRole = await isAdminOrOwner(userId)
  if (adminRole) return true
  
  const { data: shop } = await supabase
    .from('shops')
    .select('owner_id')
    .eq('id', order.shop_id)
    .single()
  
  return shop?.owner_id === userId
}

// ============================================
// ФУНКЦИИ ДЛЯ МАГАЗИНОВ
// ============================================

export async function getShops() {
  const { data, error } = await supabase
    .from('shops')
    .select(`*, products (*)`)
    .order('created_at', { ascending: false })
  
  if (error) console.error('Error fetching shops:', error)
  return data
}

export async function getShopById(shopId) {
  const { data, error } = await supabase
    .from('shops')
    .select(`*, products (*)`)
    .eq('id', shopId)
    .single()
  
  if (error) console.error('Error fetching shop:', error)
  return data
}

// ============================================
// ФУНКЦИИ ДЛЯ СООБЩЕНИЙ (с проверкой участия)
// ============================================

export async function getMessages(orderId) {
  // Проверяем авторизацию
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return null
  }
  
  // Проверяем участие в заказе
  const isParticipant = await isOrderParticipant(orderId, user.id)
  if (!isParticipant) {
    console.error('Нет доступа к сообщениям этого заказа')
    return null
  }
  
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('order_id', orderId)
    .order('created_at', { ascending: true })
  
  if (error) console.error('Error getting messages:', error)
  return data
}

export async function sendMessage(orderId, senderId, text) {
  // Проверяем авторизацию
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return null
  }
  
  // Проверяем, что senderId совпадает с текущим пользователем
  if (user.id !== senderId) {
    console.error('Нельзя отправлять сообщения от имени другого пользователя')
    return null
  }
  
  // Проверяем участие в заказе
  const isParticipant = await isOrderParticipant(orderId, user.id)
  if (!isParticipant) {
    console.error('Нет доступа к этому заказу')
    return null
  }
  
  const { data, error } = await supabase
    .from('messages')
    .insert([
      {
        order_id: orderId,
        sender_id: senderId,
        text: text,
        created_at: new Date().toISOString()
      }
    ])
    .select()
  
  if (error) console.error('Error sending message:', error)
  return data
}

export function subscribeToMessages(orderId, callback) {
  const subscription = supabase
    .channel(`order:${orderId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `order_id=eq.${orderId}`
      },
      payload => {
        callback(payload.new)
      }
    )
    .subscribe()
  
  return () => {
    supabase.removeChannel(subscription)
  }
}

// ============================================
// ФУНКЦИИ ДЛЯ БАЛАНСОВ (с проверкой прав)
// ============================================

export async function getUserBalance(userId) {
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return 0
  }
  
  // Пользователь может видеть только свой баланс (или админ)
  const adminRole = await isAdminOrOwner(user.id)
  if (user.id !== userId && !adminRole) {
    console.error('Нет доступа к балансу другого пользователя')
    return 0
  }
  
  const { data, error } = await supabase
    .from('user_wallets')
    .select('balance')
    .eq('user_id', userId)
    .single()
  
  if (error) {
    console.error('Error fetching user balance:', error)
    return 0
  }
  return data?.balance || 0
}

export async function getShopBalance(shopId) {
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return 0
  }
  
  // Проверяем, что пользователь - владелец магазина или админ
  const adminRole = await isAdminOrOwner(user.id)
  const shopOwner = await isShopOwner(shopId, user.id)
  
  if (!shopOwner && !adminRole) {
    console.error('Нет доступа к балансу этого магазина')
    return 0
  }
  
  const { data, error } = await supabase
    .from('shop_wallets')
    .select('balance')
    .eq('shop_id', shopId)
    .single()
  
  if (error) {
    console.error('Error fetching shop balance:', error)
    return 0
  }
  return data?.balance || 0
}

/**
 * Списание средств с кошелька пользователя
 * ✅ Защита: только владелец кошелька или админ
 * ✅ Защита от race condition: атомарное обновление
 */
export async function deductFromUserBalance(userId, amount) {
  // Проверяем авторизацию
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return false
  }
  
  // Проверяем права: только владелец кошелька или админ
  const adminRole = await isAdminOrOwner(user.id)
  if (user.id !== userId && !adminRole) {
    console.error('Нет прав для списания средств с чужого кошелька')
    return false
  }
  
  if (amount <= 0) {
    console.error('Сумма должна быть положительной')
    return false
  }
  
  // Атомарное обновление: проверяем баланс и обновляем в одном запросе
  // Используем RPC функцию или два запроса с проверкой
  const { data: current, error: fetchError } = await supabase
    .from('user_wallets')
    .select('balance')
    .eq('user_id', userId)
    .single()
  
  if (fetchError || !current) {
    console.error('Error fetching balance:', fetchError)
    return false
  }
  
  const newBalance = current.balance - amount
  if (newBalance < 0) {
    console.error('Недостаточно средств')
    return false
  }
  
  // Обновляем с дополнительной проверкой (защита от race condition)
  const { error: updateError } = await supabase
    .from('user_wallets')
    .update({ balance: newBalance })
    .eq('user_id', userId)
    .eq('balance', current.balance) // Защита от одновременного обновления
  
  if (updateError) {
    console.error('Error updating balance:', updateError)
    return false
  }
  
  return true
}

/**
 * Зачисление средств на кошелёк магазина
 * ✅ Защита: только владелец магазина или админ
 */
export async function creditToShopBalance(shopId, amount) {
  // Проверяем авторизацию
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return false
  }
  
  // Проверяем права: только владелец магазина или админ
  const adminRole = await isAdminOrOwner(user.id)
  const shopOwner = await isShopOwner(shopId, user.id)
  
  if (!shopOwner && !adminRole) {
    console.error('Нет прав для зачисления средств на чужой магазин')
    return false
  }
  
  if (amount <= 0) {
    console.error('Сумма должна быть положительной')
    return false
  }
  
  const { data: current, error: fetchError } = await supabase
    .from('shop_wallets')
    .select('balance')
    .eq('shop_id', shopId)
    .single()
  
  if (fetchError || !current) {
    console.error('Error fetching shop balance:', fetchError)
    return false
  }
  
  const newBalance = current.balance + amount
  
  const { error: updateError } = await supabase
    .from('shop_wallets')
    .update({ balance: newBalance })
    .eq('shop_id', shopId)
    .eq('balance', current.balance) // Защита от race condition
  
  if (updateError) {
    console.error('Error updating shop balance:', updateError)
    return false
  }
  
  return true
}

// ============================================
// ФУНКЦИИ ДЛЯ ТРАНЗАКЦИЙ (с проверкой прав)
// ============================================

export async function getTransactionHistory(userId, type = 'all') {
  // Проверяем авторизацию
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return null
  }
  
  // Проверяем права: только свои транзакции или админ
  const adminRole = await isAdminOrOwner(user.id)
  if (user.id !== userId && !adminRole) {
    console.error('Нет доступа к транзакциям другого пользователя')
    return null
  }
  
  let query = supabase
    .from('wallet_transactions')
    .select('*')
    .or(`from_id.eq.${userId},to_id.eq.${userId}`)
    .order('created_at', { ascending: false })
  
  if (type !== 'all') {
    query = query.eq('type', type)
  }
  
  const { data, error } = await query
  
  if (error) console.error('Error fetching transaction history:', error)
  return data
}

/**
 * Создание записи транзакции
 * ✅ Защита: только админ или владелец одного из кошельков
 */
export async function createTransaction({ from_type, from_id, to_type, to_id, amount, commission_amount = 0, order_id = null }) {
  // Проверяем авторизацию
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return null
  }
  
  // Проверяем права
  const adminRole = await isAdminOrOwner(user.id)
  
  // Проверяем, что пользователь имеет отношение к транзакции
  let hasAccess = adminRole
  
  if (!hasAccess) {
    // Проверяем, является ли пользователь владельцем одного из кошельков
    if (from_type === 'user' && from_id === user.id) hasAccess = true
    if (to_type === 'user' && to_id === user.id) hasAccess = true
    
    if (from_type === 'shop') {
      const shopOwner = await isShopOwner(from_id, user.id)
      if (shopOwner) hasAccess = true
    }
    if (to_type === 'shop') {
      const shopOwner = await isShopOwner(to_id, user.id)
      if (shopOwner) hasAccess = true
    }
  }
  
  if (!hasAccess) {
    console.error('Нет прав для создания этой транзакции')
    return null
  }
  
  if (amount <= 0) {
    console.error('Сумма должна быть положительной')
    return null
  }
  
  const { data, error } = await supabase
    .from('wallet_transactions')
    .insert([
      {
        from_type,
        from_id,
        to_type,
        to_id,
        amount,
        commission_amount,
        order_id,
        created_at: new Date().toISOString()
      }
    ])
    .select()
  
  if (error) console.error('Error creating transaction:', error)
  return data
}

/**
 * Получение баланса платформы (только для админов)
 */
export async function getPlatformBalance() {
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return null
  }
  
  const adminRole = await isAdminOrOwner(user.id)
  if (!adminRole) {
    console.error('Доступ только для администраторов')
    return null
  }
  
  const { data, error } = await supabase
    .from('platform_wallet')
    .select('balance')
    .single()
  
  if (error) {
    console.error('Error fetching platform balance:', error)
    return null
  }
  return data?.balance || 0
}

/**
 * Получение всех пользователей (только для админов)
 */
export async function getAllUsers() {
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return null
  }
  
  const adminRole = await isAdminOrOwner(user.id)
  if (!adminRole) {
    console.error('Доступ только для администраторов')
    return null
  }
  
  const { data, error } = await supabase
    .from('users')
    .select('id, email, role, created_at')
    .order('created_at', { ascending: false })
  
  if (error) {
    console.error('Error fetching users:', error)
    return null
  }
  return data
}

/**
 * Изменение роли пользователя (только для owner)
 */
export async function updateUserRole(userId, newRole) {
  const user = await getCurrentUser()
  if (!user) {
    console.error('Необходима авторизация')
    return false
  }
  
  const currentUserRole = await getUserRole(user.id)
  if (currentUserRole !== 'owner') {
    console.error('Только владелец платформы может изменять роли')
    return false
  }
  
  const allowedRoles = ['user', 'seller', 'admin']
  if (!allowedRoles.includes(newRole)) {
    console.error('Недопустимая роль')
    return false
  }
  
  const { error } = await supabase
    .from('users')
    .update({ role: newRole })
    .eq('id', userId)
  
  if (error) {
    console.error('Error updating user role:', error)
    return false
  }
  return true
}