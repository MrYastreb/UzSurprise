// src/pages/BalancePage.jsx
import { useEffect, useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase, supabaseRestGet } from '../utils/supabaseClient';
import {
  subscribeToUserBalance,
  subscribeToShopBalance
} from '../utils/balance';

function getTodayRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    dateLabel: now.toLocaleDateString('ru-RU')
  };
}

export default function BalancePage({ user, currentRole, currentShopId }) {
  const { t } = useTranslation();
  const [balance, setBalance] = useState(0);
  const [shopName, setShopName] = useState('');
  const [todayStats, setTodayStats] = useState({
    sales: 0,
    debt: 0,
    dateLabel: getTodayRange().dateLabel
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [errorType, setErrorType] = useState(null); // 'no_shop' | 'fetch'

  // Состояния для модального окна пополнения (Покупатель)
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('50000');
  const [selectedProvider, setSelectedProvider] = useState('payme'); // 'payme' | 'click' | 'paynet'
  const [isProcessing, setIsProcessing] = useState(false);

  const currentUserId = user?.id || null;
  const hasLoadedOnceRef = useRef(false);

  const fetchTodaySellerStats = useCallback(async (shopId) => {
    const { dateLabel } = getTodayRange();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const lookbackIso = new Date(startOfToday.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();

    // 1. Название магазина
    let resolvedShopName = '';
    try {
      const shopRows = await supabaseRestGet(
        `/shops?select=id,name,commission_debt&id=eq.${encodeURIComponent(shopId)}&limit=1`
      );
      if (Array.isArray(shopRows) && shopRows[0]) {
        resolvedShopName = shopRows[0].name || '';
      }
    } catch (e) {
      console.warn('Не удалось загрузить название магазина:', e);
    }

    // 2. Завершённые заказы магазина за сегодня (00:00 - 24:00) по completed_at (с fallback на created_at)
    const { data: ordersData, error: ordersError } = await supabase
      .from('orders')
      .select(
        'id, total_amount, status, order_status, created_at, completed_at, commission_invoice_id, commission_amount, platform_fee_amount, fee_recorded'
      )
      .eq('shop_id', shopId)
      .gte('created_at', lookbackIso);

    if (ordersError) {
      throw ordersError;
    }

    const startMs = startOfToday.getTime();
    const endMs = endOfToday.getTime();

    const todayOrders = (Array.isArray(ordersData) ? ordersData : []).filter((o) => {
      const isCompleted = o.status === 'completed' || o.order_status === 'completed';
      if (!isCompleted) return false;

      const effectiveDate = o.completed_at || o.created_at;
      const effectiveMs = effectiveDate ? new Date(effectiveDate).getTime() : NaN;
      return !Number.isNaN(effectiveMs) && effectiveMs >= startMs && effectiveMs <= endMs;
    });

    // Полная сумма (100%) проданных товаров за сегодня поступает в магазин
    const todaySales = todayOrders.reduce(
      (sum, o) => sum + (parseFloat(o.total_amount) || 0),
      0
    );

    // 3. Проверяем статусы счетов в shop_commission_invoices: если 5% уже отчислены (invoice.status === 'paid'), долг = 0
    const invoiceIds = [
      ...new Set(todayOrders.map((o) => o.commission_invoice_id).filter(Boolean))
    ];

    let paidInvoiceIds = new Set();
    if (invoiceIds.length > 0) {
      const { data: invoicesData, error: invError } = await supabase
        .from('shop_commission_invoices')
        .select('id, status')
        .in('id', invoiceIds);

      if (!invError && Array.isArray(invoicesData)) {
        paidInvoiceIds = new Set(
          invoicesData
            .filter((inv) => inv.status === 'paid')
            .map((inv) => inv.id)
        );
      }
    }

    const unpaidOrdersSales = todayOrders
      .filter((o) => !(o.commission_invoice_id && paidInvoiceIds.has(o.commission_invoice_id)))
      .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0);

    const todayDebt =
      unpaidOrdersSales > 0 ? Math.round(unpaidOrdersSales * 0.05 * 100) / 100 : 0;

    return {
      shopName: resolvedShopName,
      sales: todaySales,
      debt: todayDebt,
      dateLabel
    };
  }, []);

  const fetchBalance = useCallback(
    async ({ showSpinner = true, isCancelled = () => false } = {}) => {
      if (!currentUserId) {
        if (!isCancelled()) {
          setBalance(0);
          setShopName('');
          setTodayStats({ sales: 0, debt: 0, dateLabel: getTodayRange().dateLabel });
          setError(null);
          setErrorType(null);
          setLoading(false);
        }
        return;
      }

      if (currentRole === 'seller' && !currentShopId) {
        if (!isCancelled()) {
          setError(t('balancePage.noShopError'));
          setErrorType('no_shop');
          setLoading(false);
        }
        return;
      }

      if (showSpinner) {
        setLoading(true);
      }
      setError(null);
      setErrorType(null);

      const watchdogTimer = setTimeout(() => {
        if (!isCancelled()) {
          setLoading(false);
          setError('Balansni yuklab bolmadi.');
          setErrorType('fetch');
        }
      }, 8000);

      try {
        let balanceValue = 0;

        if (currentRole === 'seller' && currentShopId) {
          const rows = await supabaseRestGet(
            `/shop_wallets?select=balance&shop_id=eq.${encodeURIComponent(currentShopId)}&limit=1`
          );
          if (isCancelled()) return;

          const existing = Array.isArray(rows) ? rows[0] : null;
          if (!existing) {
            const { data: newWallet } = await supabase
              .from('shop_wallets')
              .insert([{ shop_id: currentShopId, balance: 0 }], { upsert: true })
              .select()
              .single();
            if (isCancelled()) return;
            balanceValue = newWallet?.balance || 0;
          } else {
            balanceValue = existing?.balance ?? 0;
          }

          const stats = await fetchTodaySellerStats(currentShopId);
          if (isCancelled()) return;
          setShopName(stats.shopName);
          setTodayStats({
            sales: stats.sales,
            debt: stats.debt,
            dateLabel: stats.dateLabel
          });
        } else {
          const rows = await supabaseRestGet(
            `/user_wallets?select=balance&user_id=eq.${encodeURIComponent(currentUserId)}&limit=1`
          );
          if (isCancelled()) return;

          const existing = Array.isArray(rows) ? rows[0] : null;
          if (!existing) {
            const { data: newWallet } = await supabase
              .from('user_wallets')
              .insert([{ user_id: currentUserId, balance: 20000 }], { upsert: true })
              .select()
              .single();
            if (isCancelled()) return;
            balanceValue = newWallet?.balance || 20000;
          } else {
            balanceValue = existing?.balance ?? 0;
          }
        }

        setBalance(balanceValue);
        setError(null);
        setErrorType(null);
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (isCancelled()) return;
        console.error('❌ Xatolik:', err);
        setError('Balansni yuklab bolmadi.');
        setErrorType('fetch');
      } finally {
        clearTimeout(watchdogTimer);
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [currentUserId, currentRole, currentShopId, fetchTodaySellerStats, t]
  );

  useEffect(() => {
    let cancelled = false;

    fetchBalance({
      showSpinner: !hasLoadedOnceRef.current,
      isCancelled: () => cancelled
    });

    let subscription;
    if (currentRole === 'seller' && currentShopId) {
      subscription = subscribeToShopBalance(currentShopId, (newBalance) => {
        if (!cancelled) {
          setBalance(newBalance);
          fetchTodaySellerStats(currentShopId)
            .then((stats) => {
              if (!cancelled) {
                setShopName(stats.shopName);
                setTodayStats({
                  sales: stats.sales,
                  debt: stats.debt,
                  dateLabel: stats.dateLabel
                });
              }
            })
            .catch(() => {});
        }
      });
    } else if (currentUserId) {
      subscription = subscribeToUserBalance(currentUserId, (newBalance) => {
        if (!cancelled) {
          setBalance(newBalance);
        }
      });
    }

    return () => {
      cancelled = true;
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, [currentUserId, currentRole, currentShopId, fetchBalance, fetchTodaySellerStats]);

  // Обработчик пополнения баланса
  const handleTopUpSubmit = async (e) => {
    e.preventDefault();
    const amountNum = parseFloat(topUpAmount);

    if (!amountNum || amountNum < 1000) {
      alert('Минимальная сумма пополнения — 1 000 UZS');
      return;
    }

    if (!currentUserId) {
      alert('Необходимо войти в аккаунт');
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
          to_id: currentUserId,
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

  if (loading && !hasLoadedOnceRef.current) {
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
          {errorType === 'no_shop' ? (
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
          ) : (
            <button
              onClick={() => fetchBalance({ showSpinner: true })}
              style={{
                backgroundColor: '#e91e63',
                color: 'white',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: 'bold'
              }}
            >
              🔄 {t('shopsPage.retry') || 'Повторить'}
            </button>
          )}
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
        {isSeller && shopName && (
          <div style={{
            fontSize: '1.05rem',
            fontWeight: '600',
            color: '#212529',
            marginBottom: '12px',
            paddingBottom: '10px',
            borderBottom: '1px solid #f1f3f5'
          }}>
            🏪 {shopName}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: isSeller ? '18px' : '15px' }}>
          <span style={{ fontSize: '1.1rem', color: '#495057', fontWeight: '500' }}>
            {isSeller ? t('balancePage.shopBalance') : t('balancePage.userBalance')}
          </span>
          <strong style={{ fontSize: '1.8rem', color: '#e91e63', fontWeight: '700' }}>
            {balance.toLocaleString('ru-RU')} UZS
          </strong>
        </div>

        {/* Блок статистики за сегодня (00:00 - 24:00) для продавца */}
        {isSeller && (
          <div style={{
            padding: '14px 16px',
            backgroundColor: '#f8f9fa',
            borderRadius: '12px',
            border: '1px solid #e9ecef'
          }}>
            <div style={{ fontSize: '0.9rem', fontWeight: '600', color: '#495057', marginBottom: '10px' }}>
              За сегодня ({todayStats.dateLabel}, 00:00 – 24:00)
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.95rem', color: '#333' }}>
                Поступило за сегодня (проданные товары):
              </span>
              <strong style={{ fontSize: '1.05rem', color: '#198754' }}>
                {todayStats.sales.toLocaleString('ru-RU')} UZS
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.95rem', color: '#333' }}>
                Долг платформе (5%):
              </span>
              <strong style={{ fontSize: '1.05rem', color: todayStats.debt > 0 ? '#d63384' : '#495057' }}>
                {todayStats.debt.toLocaleString('ru-RU')} UZS
              </strong>
            </div>
          </div>
        )}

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