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

// Безопасная обёртка над localStorage с fallback на память (для мобильных браузеров/WebView)
const memoryStorage = new Map()

function createSafeStorage() {
  return {
    getItem(key) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(key)
        }
      } catch {
        // Fallback при блокировке localStorage
      }
      return memoryStorage.has(key) ? memoryStorage.get(key) : null
    },
    setItem(key, value) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(key, value)
          return
        }
      } catch {
        // Fallback при недоступности/квоте localStorage
      }
      memoryStorage.set(key, String(value))
    },
    removeItem(key) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(key)
        }
      } catch {
        // Игнорируем ошибку при удалении
      }
      memoryStorage.delete(key)
    }
  }
}

const safeStorage = createSafeStorage()

// Обход Web Locks API (navigator.locks), который может зависать на мобильных устройствах
const noOpLock = async (_name, _acquireTimeout, fn) => await fn()

function readStoredAccessToken() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null
    }
    const storageKey = Object.keys(window.localStorage).find(
      (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
    )
    if (!storageKey) return null

    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return null

    const parsed = JSON.parse(raw)
    if (typeof parsed?.access_token === 'string' && parsed.access_token) {
      return parsed.access_token
    }
    if (Array.isArray(parsed) && typeof parsed[0]?.access_token === 'string') {
      return parsed[0].access_token
    }
  } catch {
    // Используем anon key при недоступности localStorage или ошибке парсинга
  }
  return null
}

// Настройка единственного экземпляра с безопасным хранилищем и обходом auth-lock
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    storage: safeStorage,
    lock: noOpLock
  }
})

// Прямой REST GET к PostgREST в обход auth-lock при пробуждении вкладки
export async function supabaseRestGet(pathWithQuery) {
  const cleanPath = pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`
  const url = `${supabaseUrl}/rest/v1${cleanPath}`
  const accessToken = readStoredAccessToken() || supabaseAnonKey

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`HTTP ${response.status}: ${errText || response.statusText}`)
  }

  return response.json()
}

// Получение магазинов пользователя с товарами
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

// Получение сообщений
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