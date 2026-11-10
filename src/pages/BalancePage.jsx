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

  // Состояния для модального окна пополнения (Покупатель)
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('50000');
  const [selectedProvider, setSelectedProvider] = useState('payme'); // 'payme' | 'click' | 'paynet'
  const [isProcessing, setIsProcessing] = useState(false);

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
              .insert([{ user_id: user.id, balance: 20000 }], { upsert: true })
              .select()
              .single();
            balanceValue = newWallet?.balance || 20000;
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

  // Обработчик пополнения баланса
  const handleTopUpSubmit = async (e) => {
    e.preventDefault();
    const amountNum = parseFloat(topUpAmount);

    if (!amountNum || amountNum < 1000) {
      alert('Минимальная сумма пополнения — 1 000 UZS');
      return;
    }

    setIsProcessing(true);

    try {
      // 1. Создаем транзакцию с учетом реальных колонок таблицы wallet_transactions
      const { data: transaction, error: txError } = await supabase
        .from('wallet_transactions')
        .insert([{
          from_type: 'external',
          from_id: null,
          to_type: 'user',
          to_id: user.id,
          amount: amountNum,
          type: 'buyer_top_up',
          status: 'pending',
          description: `Пополнение баланса через ${selectedProvider.toUpperCase()}`
        }])
        .select()
        .single();

      if (txError) {
        console.error('Supabase transaction error:', txError);
        throw txError;
      }

      // 2. Формируем ссылку на платежный шлюз
      let checkoutUrl = '';
      const merchantId = 'YOUR_MERCHANT_ID'; 

      if (selectedProvider === 'payme') {
        const paymeAmount = amountNum * 100; // в тийинах
        const params = `m=${merchantId};ac.tx_id=${transaction.id};a=${paymeAmount}`;
        const base64Params = btoa(params);
        checkoutUrl = `https://checkout.paycom.uz/${base64Params}`;
      } else if (selectedProvider === 'click') {
        checkoutUrl = `https://my.click.uz/services/pay?service_id=YOUR_SERVICE_ID&merchant_id=${merchantId}&amount=${amountNum}&transaction_param=${transaction.id}`;
      } else if (selectedProvider === 'paynet') {
        alert(`Оплата через Paynet успешно инициирована. ID транзакции: ${transaction.id}`);
        setIsProcessing(false);
        setShowTopUpModal(false);
        return;
      }

      // 3. Перенаправление на шлюз оплаты
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      }
    } catch (err) {
      console.error('❌ Ошибка инициации пополнения:', err);
      alert('Произошла ошибка при создании платежа. Проверьте консоль.');
    } finally {
      setIsProcessing(false);
    }
  };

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

  const isSeller = currentRole === 'seller' && currentShopId;

  return (
    <div style={{ padding: '20px', maxWidth: '600px', margin: '0 auto' }}>
      <h2 style={{ marginBottom: '15px' }}>{t('balancePage.title')}</h2>

      {/* Карточка баланса */}
      <div style={{
        padding: '24px',
        backgroundColor: '#ffffff',
        borderRadius: '16px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
        border: '1px solid #e9ecef',
        marginBottom: '20px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <span style={{ fontSize: '1.1rem', color: '#495057', fontWeight: '500' }}>
            {isSeller ? t('balancePage.shopBalance') : t('balancePage.userBalance')}
          </span>
          <strong style={{ fontSize: '1.8rem', color: '#e91e63', fontWeight: '700' }}>
            {balance.toLocaleString('ru-RU')} UZS
          </strong>
        </div>

        {/* Кнопка пополнения для покупателя */}
        {!isSeller && (
          <button
            onClick={() => setShowTopUpModal(true)}
            style={{
              width: '100%',
              padding: '12px',
              backgroundColor: '#e91e63',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              fontSize: '1rem',
              fontWeight: '600',
              cursor: 'pointer',
              boxShadow: '0 2px 6px rgba(233, 30, 99, 0.3)'
            }}
          >
            💳 Пополнить кошелёк
          </button>
        )}
      </div>

      {/* Модальное окно пополнения (в стиле OLX) */}
      {showTopUpModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '15px'
        }}>
          <div style={{
            backgroundColor: '#fff',
            borderRadius: '16px',
            padding: '24px',
            maxWidth: '450px',
            width: '100%',
            boxShadow: '0 10px 25px rgba(0,0,0,0.2)'
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '15px', color: '#333' }}>Пополнение счёта</h3>

            <form onSubmit={handleTopUpSubmit}>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500', color: '#333' }}>
                  Сумма пополнения (UZS):
                </label>
                <input
                  type="number"
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(e.target.value)}
                  min="1000"
                  step="1000"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #ccc',
                    fontSize: '1.1rem',
                    backgroundColor: '#fff',
                    color: '#333'
                  }}
                  required
                />
              </div>

              {/* Быстрые кнопки выбора суммы */}
              <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
                {['20000', '50000', '100000', '200000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTopUpAmount(amt)}
                    style={{
                      flex: 1,
                      padding: '8px 4px',
                      borderRadius: '6px',
                      border: topUpAmount === amt ? '2px solid #e91e63' : '1px solid #ccc',
                      backgroundColor: topUpAmount === amt ? '#fff0f5' : '#f8f9fa',
                      color: '#333',
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    {parseInt(amt).toLocaleString()}
                  </button>
                ))}
              </div>

              <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', color: '#333' }}>
                Выберите способ оплаты:
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
                {[
                  { id: 'payme', name: 'Payme', icon: '🔹' },
                  { id: 'click', name: 'ClickUZ', icon: '🔷' },
                  { id: 'paynet', name: 'PAYNET', icon: '🟢' }
                ].map((provider) => (
                  <label
                    key={provider.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      padding: '12px',
                      borderRadius: '10px',
                      border: selectedProvider === provider.id ? '2px solid #e91e63' : '1px solid #ddd',
                      backgroundColor: selectedProvider === provider.id ? '#fff9fa' : '#fff',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="radio"
                      name="paymentProvider"
                      value={provider.id}
                      checked={selectedProvider === provider.id}
                      onChange={() => setSelectedProvider(provider.id)}
                      style={{ marginRight: '10px' }}
                    />
                    <span style={{ fontSize: '1.2rem', marginRight: '8px' }}>{provider.icon}</span>
                    <strong style={{ fontSize: '1rem', color: '#333' }}>{provider.name}</strong>
                  </label>
                ))}
              </div>

              {/* Кнопки действий */}
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowTopUpModal(false)}
                  disabled={isProcessing}
                  style={{
                    flex: 1,
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #ccc',
                    backgroundColor: '#f1f3f5',
                    color: '#333',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  style={{
                    flex: 1,
                    padding: '12px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: '#e91e63',
                    color: '#fff',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  {isProcessing ? 'Переход...' : 'Оплатить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}