// src/contexts/AuthContext.jsx
import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../utils/supabaseClient';

const AuthContext = createContext();
const AUTH_TIMEOUT_MS = 8000;
const OWNER_EMAIL = 'abduvahob.fg@gmail.com';

/* ============================================================
   ПРАВИЛО (deadlock supabase-js):
   внутри onAuthStateChange нельзя делать await-вызовы к Supabase.
   Callback синхронный: сначала setState, загрузка роли — в setTimeout(0).
   ============================================================ */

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
  const roleRequestRef = useRef(0); // защита от устаревших ответов при смене аккаунта

  const fetchUserRole = useCallback(async (userId, email) => {
    if (email === OWNER_EMAIL) return 'admin';
    if (!userId) return 'user';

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

  // Загрузка роли. Вызывается ТОЛЬКО вне onAuthStateChange.
  const loadRole = useCallback(async (sessionUser) => {
    if (!sessionUser) {
      if (mountedRef.current) setUserRole(null);
      return;
    }

    const requestId = ++roleRequestRef.current;
    const role = await fetchUserRole(sessionUser.id, sessionUser.email);

    // Пока грузили роль — мог смениться аккаунт
    if (!mountedRef.current) return;
    if (requestId !== roleRequestRef.current) return;

    setUserRole(role);
  }, [fetchUserRole]);

  useEffect(() => {
    mountedRef.current = true;

    // Страховка: loading снимется максимум через 10 секунд
    const hardStop = setTimeout(() => {
      if (mountedRef.current) setLoading(false);
    }, 10000);

    const initAuth = async () => {
      try {
        const sessionPromise = supabase.auth
          .getSession()
          .then(({ data, error }) => {
            if (error) console.warn('Error getting session:', error.message);
            return data?.session?.user ?? null;
          })
          .catch((error) => {
            console.warn('Session promise failed:', error?.message || error);
            return null;
          });

        const initialUser = await withTimeout(sessionPromise, AUTH_TIMEOUT_MS, null);

        if (!mountedRef.current) return;
        setUser(initialUser);
        await loadRole(initialUser);
      } catch (error) {
        console.error('Error in initAuth:', error);
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    };

    initAuth();

    // ✅ СИНХРОННЫЙ callback: только setState, запрос к БД — через setTimeout(0)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;

      const nextUser = session?.user ?? null;

      if (event === 'SIGNED_OUT' || !nextUser) {
        roleRequestRef.current++;
        setUser(null);
        setUserRole(null);
        setLoading(false);
        return;
      }

      setUser(nextUser);

      setTimeout(() => {
        if (mountedRef.current) loadRole(nextUser);
      }, 0);
    });

    return () => {
      mountedRef.current = false;
      clearTimeout(hardStop);
      subscription?.unsubscribe();
    };
  }, [loadRole]);

  const logout = async () => {
    roleRequestRef.current++;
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

  const isAdmin = userRole === 'admin' || user?.email === OWNER_EMAIL;
  const isOwner = userRole === 'owner';
  const isSeller = userRole === 'seller';
  const isAdminOrOwner = isAdmin || isOwner;

  const value = {
    user: user
      ? { ...user, role: user.email === OWNER_EMAIL ? 'admin' : userRole }
      : null,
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