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

  // Получение роли пользователя из таблицы users с поддержкой администратора по email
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

  // Функция выхода с полной очисткой хранилища для мобильных устройств
  const logout = async () => {
    try {
      await supabase.auth.signOut({ scope: 'global' });
    } catch (error) {
      console.error('Error in logout:', error);
    } finally {
      setUser(null);
      setUserRole(null);
      // Принудительно очищаем все ключи Supabase из localStorage на мобильных
      Object.keys(localStorage).forEach((key) => {
        if (key.includes('supabase.auth.token') || key.includes('sb-')) {
          localStorage.removeItem(key);
        }
      });
    }
  };

  // Функции проверки прав
  const isAdmin = userRole === 'admin';
  const isOwner = userRole === 'owner';
  const isSeller = userRole === 'seller';
  const isAdminOrOwner = isAdmin || isOwner;

  const value = {
    user,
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