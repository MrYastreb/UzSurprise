// src/contexts/AuthContext.jsx
import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../utils/supabaseClient';

const AuthContext = createContext();
const AUTH_TIMEOUT_MS = 6000;

function withTimeout(promise, ms, fallbackValue) {
  return Promise.race([
    promise,
    new Promise((resolve) => {
      setTimeout(() => resolve(fallbackValue), ms);
    })
  ]);
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  // Получение роли с приоритетом для админа по email и безопасным запросом
  const fetchUserRole = useCallback(async (userId, email) => {
    if (email === 'abduvahob.fg@gmail.com') {
      return 'admin';
    }
    if (!userId) {
      return 'user';
    }

    try {
      const rolePromise = supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) {
            console.warn('Error fetching user role:', error.message);
            return 'user';
          }
          return data?.role || 'user';
        });

      return await withTimeout(rolePromise, AUTH_TIMEOUT_MS, 'user');
    } catch (error) {
      console.warn('Error in fetchUserRole:', error?.message || error);
      return 'user';
    }
  }, []);

  // Инициализация аутентификации
  useEffect(() => {
    mountedRef.current = true;

    const syncAuthState = async (sessionUser, isInitial = false) => {
      const currentUser = sessionUser ?? null;

      if (mountedRef.current) {
        setUser(currentUser);
      }

      if (!currentUser) {
        if (mountedRef.current) {
          setUserRole(null);
          if (isInitial) setLoading(false);
        }
        return;
      }

      const role = await fetchUserRole(currentUser.id, currentUser.email);
      if (mountedRef.current) {
        setUserRole(role);
        if (isInitial) setLoading(false);
      }
    };

    const initAuth = async () => {
      try {
        const sessionPromise = supabase.auth
          .getSession()
          .then(({ data, error }) => {
            if (error) {
              console.warn('Error getting session:', error.message);
            }
            return data?.session?.user ?? null;
          })
          .catch((error) => {
            console.warn('Session promise failed:', error?.message || error);
            return null;
          });

        const initialUser = await withTimeout(sessionPromise, AUTH_TIMEOUT_MS, null);
        await syncAuthState(initialUser, true);
      } catch (error) {
        console.error('Error in initAuth:', error);
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      syncAuthState(session?.user ?? null, false);
    });

    return () => {
      mountedRef.current = false;
      subscription?.unsubscribe();
    };
  }, [fetchUserRole]);

  // Функция выхода с очисткой ключей сессии
  const logout = async () => {
    setUser(null);
    setUserRole(null);

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        Object.keys(window.localStorage).forEach((key) => {
          if (key.includes('supabase') || key.startsWith('sb-') || key.includes('auth')) {
            window.localStorage.removeItem(key);
          }
        });
      }
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.clear();
      }
    } catch (e) {
      console.error('Error clearing storage:', e);
    }

    try {
      await withTimeout(supabase.auth.signOut({ scope: 'local' }), 3000, null);
    } catch (error) {
      console.warn('Error in sign out:', error?.message || error);
    }
  };

  // Функции проверки прав
  const isAdmin = userRole === 'admin' || user?.email === 'abduvahob.fg@gmail.com';
  const isOwner = userRole === 'owner';
  const isSeller = userRole === 'seller';
  const isAdminOrOwner = isAdmin || isOwner;

  const value = {
    user: user ? { ...user, role: user.email === 'abduvahob.fg@gmail.com' ? 'admin' : userRole } : null,
    userRole,
    loading,
    logout,
    isAdmin,
    isOwner,
    isSeller,
    isAdminOrOwner,
    fetchUserRole
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}