// src/contexts/ShopContext.jsx
import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../utils/supabaseClient';
import { useAuth } from './AuthContext';

const ShopContext = createContext();
const SHOPS_TIMEOUT_MS = 12000;

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timeout`)), ms)
    )
  ]);
}

export function useShop() {
  const context = useContext(ShopContext);
  if (!context) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
}

export function ShopProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [currentShop, setCurrentShop] = useState(null);
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const mountedRef = useRef(true);
  const requestRef = useRef(0);

  const fetchUserShops = useCallback(async (retryCount = 0) => {
    if (!userId) {
      setShops([]);
      setCurrentShop(null);
      setError(null);
      setLoading(false);
      return;
    }

    const requestId = ++requestRef.current;

    setLoading(true);
    setError(null);

    try {
      const { data, error: shopsError } = await withTimeout(
        supabase
          .from('shops')
          .select('*')
          .eq('owner_id', userId)
          .order('created_at', { ascending: false }),
        SHOPS_TIMEOUT_MS,
        'Shops'
      );

      if (!mountedRef.current || requestId !== requestRef.current) return;
      if (shopsError) throw shopsError;

      const list = data || [];
      setShops(list);

      // Сохраняем выбранный магазин, если он ещё существует
      setCurrentShop((prev) => {
        if (list.length === 0) return null;
        if (!prev) return list[0];
        return list.find((s) => s.id === prev.id) || list[0];
      });
    } catch (err) {
      if (!mountedRef.current || requestId !== requestRef.current) return;

      if (err?.message === 'Shops timeout' && retryCount < 1) {
        await new Promise((r) => setTimeout(r, 2000));
        if (mountedRef.current) return fetchUserShops(retryCount + 1);
        return;
      }

      console.error('Error in fetchUserShops:', err?.message || err);
      setError(err?.message || 'Shops load failed');
    } finally {
      if (mountedRef.current && requestId === requestRef.current) {
        setLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    mountedRef.current = true;
    fetchUserShops();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchUserShops]);

  const value = {
    currentShop,
    setCurrentShop,
    shops,
    loading,
    error,
    refreshShops: fetchUserShops
  };

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}