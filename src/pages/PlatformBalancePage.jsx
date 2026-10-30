// src/pages/PlatformBalancePage.jsx
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../utils/supabaseClient';

export default function PlatformBalancePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading, isAdminOrOwner } = useAuth();
  const [balance, setBalance] = useState(null);
  const [stats, setStats] = useState({ totalTransactions: 0, totalReceived: 0 });
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login');
      return;
    }
    
    if (!loading && !isAdminOrOwner) {
      navigate('/');
      return;
    }
  }, [user, loading, isAdminOrOwner, navigate]);

  useEffect(() => {
    const fetchPlatformData = async () => {
      if (!user || !isAdminOrOwner) return;

      try {
        const { data: wallet, error: walletError } = await supabase
          .from('platform_wallet')
          .select('balance')
          .single();
        
        if (walletError) {
          console.error('Ошибка получения баланса:', walletError);
        }

        const currentBalance = wallet?.balance || 0;

        const { count: txCount, error: countError } = await supabase
          .from('orders')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'completed');

        if (countError) {
          console.error('Ошибка подсчета транзакций:', countError);
        }

        setBalance(currentBalance);
        setStats({
          totalTransactions: txCount || 0,
          totalReceived: currentBalance
        });
      } catch (err) {
        console.error('Ошибка загрузки данных платформы:', err);
      } finally {
        setDataLoading(false);
      }
    };

    fetchPlatformData();
  }, [user, isAdminOrOwner]);

  if (loading || dataLoading) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>{t('platformBalancePage.loading')}</div>;
  }

  if (!isAdminOrOwner) {
    return <div>{t('platformBalancePage.accessDenied')}</div>;
  }

  return (
    <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto' }}>
      <h1 style={{ marginBottom: '30px', textAlign: 'center' }}>{t('platformBalancePage.title')}</h1>
      
      <div style={{
        padding: '30px',
        backgroundColor: '#e8f5e9',
        borderRadius: '12px',
        textAlign: 'center',
        marginBottom: '30px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
      }}>
        <div style={{ fontSize: '1.2rem', color: '#666', marginBottom: '10px' }}>
          {t('platformBalancePage.currentBalance')}
        </div>
        <div style={{ 
          fontSize: '3rem', 
          color: '#2e7d32', 
          fontWeight: 'bold',
          margin: '10px 0'
        }}>
          {balance?.toLocaleString('ru-RU')} UZS
        </div>
      </div>
      
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '20px',
        marginBottom: '30px'
      }}>
        <div style={{
          padding: '20px',
          backgroundColor: '#f5f5f5',
          borderRadius: '8px',
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '10px' }}>
            {t('platformBalancePage.totalTransactions')}
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 'bold', color: '#1976d2' }}>
            {stats.totalTransactions}
          </div>
        </div>
        
        <div style={{
          padding: '20px',
          backgroundColor: '#f5f5f5',
          borderRadius: '8px',
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '10px' }}>
            {t('platformBalancePage.totalReceived')}
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 'bold', color: '#388e3c' }}>
            {stats.totalReceived.toLocaleString('ru-RU')} UZS
          </div>
        </div>
      </div>
    </div>
  );
}