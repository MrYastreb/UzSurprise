// src/pages/BalancePage.jsx
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import { 
  subscribeToUserBalance, 
  subscribeToShopBalance 
} from '../utils/balance';

export default function BalancePage({ user, currentRole, currentShopId }) {
  const { t } = useTranslation();
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchBalance = async () => {
      if (!user) {
        setBalance(0);
        setLoading(false);
        return;
      }

      if (currentRole === 'seller' && !currentShopId) {
        setError(t('balancePage.noShopError'));
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        let balanceValue = 0;

        if (currentRole === 'seller' && currentShopId) {
          const { data, error } = await supabase
            .from('shop_wallets')
            .select('balance')
            .eq('shop_id', currentShopId)
            .single();

          if (error && !data) {
            const { data: newWallet } = await supabase
              .from('shop_wallets')
              .insert([{ shop_id: currentShopId, balance: 0 }], { upsert: true })
              .select()
              .single();
            balanceValue = newWallet?.balance || 0;
          } else {
            balanceValue = data?.balance ?? 0;
          }
        } else {
          const { data, error } = await supabase
            .from('user_wallets')
            .select('balance')
            .eq('user_id', user.id)
            .single();

          if (error && !data) {
            const { data: newWallet } = await supabase
              .from('user_wallets')
              .insert([{ user_id: user.id, balance: 0 }], { upsert: true })
              .select()
              .single();
            balanceValue = newWallet?.balance || 0;
          } else {
            balanceValue = data?.balance ?? 0;
          }
        }

        setBalance(balanceValue);
      } catch (err) {
        console.error('❌ Xatolik:', err);
        setError('Balansni yuklab bolmadi.');
      } finally {
        setLoading(false);
      }
    };

    fetchBalance();

    let subscription;
    if (currentRole === 'seller' && currentShopId) {
      subscription = subscribeToShopBalance(currentShopId, (newBalance) => {
        setBalance(newBalance);
      });
    } else if (user) {
      subscription = subscribeToUserBalance(user.id, (newBalance) => {
        setBalance(newBalance);
      });
    }

    return () => {
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, [user, currentRole, currentShopId, t]);

  if (loading) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>{t('balancePage.loading')}</div>;
  }

  if (error) {
    return (
      <div style={{ padding: '20px', maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
        <div style={{
          padding: '20px',
          backgroundColor: '#fff3e0',
          borderRadius: '12px',
          border: '1px solid #ffe0b2',
          marginBottom: '20px'
        }}>
          <div style={{ fontSize: '3rem', marginBottom: '10px' }}>🏪</div>
          <p style={{ color: '#e65100', fontSize: '1.1rem', marginBottom: '15px' }}>
            {error}
          </p>
          <a
            href="/create-shop"
            style={{
              display: 'inline-block',
              backgroundColor: '#e91e63',
              color: 'white',
              padding: '10px 20px',
              borderRadius: '8px',
              textDecoration: 'none',
              fontWeight: 'bold'
            }}
          >
            {t('balancePage.createShopBtn')}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', maxWidth: '600px', margin: '0 auto' }}>
      <h2 style={{ marginBottom: '15px' }}>{t('balancePage.title')}</h2>

      <div style={{
        padding: '20px',
        backgroundColor: '#f8f9fa',
        borderRadius: '12px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
        border: '1px solid #e9ecef'
      }}>
        <span style={{ fontSize: '1.1rem', color: '#495057', fontWeight: '500' }}>
          {currentRole === 'seller' && currentShopId ? t('balancePage.shopBalance') : t('balancePage.userBalance')}
        </span>
        <strong style={{ fontSize: '1.5rem', color: '#e91e63', fontWeight: '700' }}>
          {balance.toLocaleString('ru-RU')} UZS
        </strong>
      </div>
    </div>
  );
}