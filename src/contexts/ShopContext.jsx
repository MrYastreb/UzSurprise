// src/contexts/ShopContext.jsx
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../utils/supabaseClient';
import { useAuth } from './AuthContext';

const ShopContext = createContext();

export function useShop() {
  const context = useContext(ShopContext);
  if (!context) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
}

export function ShopProvider({ children }) {
  const { user } = useAuth();
  const [currentShop, setCurrentShop] = useState(null);
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(false);

  // Загрузка магазинов пользователя
  const fetchUserShops = useCallback(async () => {
    if (!user) {
      setShops([]);
      setCurrentShop(null);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('shops')
        .select('*')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching shops:', error);
        return;
      }

      setShops(data || []);
      
      // Если есть магазины и не выбран текущий, выбираем первый
      if (data && data.length > 0 && !currentShop) {
        setCurrentShop(data[0]);
      }
    } catch (err) {
      console.error('Error in fetchUserShops:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchUserShops();
  }, [fetchUserShops]);

  const value = {
    currentShop,
    setCurrentShop,
    shops,
    loading,
    refreshShops: fetchUserShops
  };

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}