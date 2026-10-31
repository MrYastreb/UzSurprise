// src/contexts/AuthContext.jsx
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '../utils/supabaseClient';

const AuthContext = createContext();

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

  // Получение роли с железным приоритетом для админа по email
  const fetchUserRole = useCallback(async (userId, email) => {
    if (email === 'abduvahob.fg@gmail.com') {
      return 'admin';
    }
    try {
      const { data, error } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .single();

      if (error) {
        console.error('Error fetching user role:', error);
        return 'user';
      }
      return data?.role || 'user';
    } catch (error) {
      console.error('Error in fetchUserRole:', error);
      return 'user';
    }
  }, []);

  // Инициализация аутентификации
  useEffect(() => {
    const initAuth = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const currentUser = session?.user ?? null;
        setUser(currentUser);

        if (currentUser) {
          const role = await fetchUserRole(currentUser.id, currentUser.email);
          setUserRole(role);
        } else {
          setUserRole(null);
        }
      } catch (error) {
        console.error('Error getting session:', error);
      } finally {
        setLoading(false);
      }
    };

    initAuth();

    // Подписка на изменения аутентификации
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);

      if (currentUser) {
        const role = await fetchUserRole(currentUser.id, currentUser.email);
        setUserRole(role);
      } else {
        setUserRole(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchUserRole]);

  // Функция выхода с мгновенной очисткой
  const logout = async () => {
    setUser(null);
    setUserRole(null);

    try {
      Object.keys(localStorage).forEach((key) => {
        if (key.includes('supabase') || key.includes('sb-') || key.includes('auth')) {
          localStorage.removeItem(key);
        }
      });
      localStorage.clear();
      sessionStorage.clear();
    } catch (e) {
      console.error('Error clearing storage:', e);
    }

    try {
      await supabase.auth.signOut({ scope: 'global' });
    } catch (error) {
      console.error('Error in server sign out:', error);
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