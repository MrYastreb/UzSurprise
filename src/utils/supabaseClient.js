import { createClient } from '@supabase/supabase-js'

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

// Настройка единственного экземпляра с автоматическим сохранением и восстановлением сессии из URL
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    storage: window.localStorage
  }
})

// Пример получения магазинов пользователя
export async function getUserShops(userId) {
  const { data, error } = await supabase
    .from('shops')
    .select(`
      *,
      products (*)
    `)
    .eq('owner_id', userId)
    .order('created_at', { ascending: false })
  
  if (error) console.error('Error fetching shops:', error)
  return data
}

// Пример получения сообщений
export async function getMessages(conversationId) {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })

  if (error) console.error('Error getting messages:', error)
  return data
}

// Подписка на новые сообщения в реальном времени
export function subscribeToMessages(conversationId, callback) {
  const subscription = supabase
    .channel(`conversation:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=${conversationId}`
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