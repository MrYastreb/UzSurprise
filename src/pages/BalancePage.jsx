// src/pages/BalancePage.jsx
import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase, supabaseRestGet } from '../utils/supabaseClient';
import {
  subscribeToUserBalance,
  subscribeToShopBalance
} from '../utils/balance';
import SellerSalesStats from '../components/SellerSalesStats';

const TZ = 'Asia/Tashkent';
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

// Дневное окно строго по Ташкенту — совпадает с ночным кроном и /platform-balance
function getTodayBounds() {
  const now = new Date();
  const t = new Date(now.getTime() + TASHKENT_OFFSET_MS);
  const year = t.getUTCFullYear();
  const month = t.getUTCMonth();
  const day = t.getUTCDate();
  const startMs = Date.UTC(year, month, day, 0, 0, 0, 0) - TASHKENT_OFFSET_MS;
  const endMs = Date.UTC(year, month, day, 23, 59, 59, 999) - TASHKENT_OFFSET_MS;
  const lookbackIso = new Date(startMs - 2 * 24 * 60 * 60 * 1000).toISOString();
  const dateLabel = new Date(startMs).toLocaleDateString('ru-RU', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  return { startMs, endMs, lookbackIso, dateLabel };
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function fmtMoney(value) {
  return (Number(value) || 0).toLocaleString('ru-RU');
}

export default function BalancePage({ user, currentRole, currentShopId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [balance, setBalance] = useState(0);
  const [shopName, setShopName] = useState('');
  const [todayStats, setTodayStats] = useState({
    sales: 0,
    debt: 0,
    dateLabel: getTodayBounds().dateLabel
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [errorType, setErrorType] = useState(null); // 'no_shop' | 'fetch'
  // История бонусов покупателя (бонусная модель, ЗРУ-578)
  const [bonusTxs, setBonusTxs] = useState([]);
  const [bonusTotals, setBonusTotals] = useState({ earned: 0, spent: 0 });
  const currentUserId = user?.id || null;
  const hasLoadedOnceRef = useRef(false);

  const fetchTodaySellerStats = useCallback(async (shopId) => {
    const { startMs, endMs, lookbackIso, dateLabel } = getTodayBounds();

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

    // 2. Завершённые заказы магазина за сегодня (00:00–24:00 Ташкент) по completed_at (fallback created_at)
    const { data: ordersData, error: ordersError } = await supabase
      .from('orders')
      .select(
        'id, total_amount, status, created_at, completed_at, commission_invoice_id, commission_amount, platform_fee_amount, fee_recorded'
      )
      .eq('shop_id', shopId)
      .gte('created_at', lookbackIso);
    if (ordersError) {
      throw ordersError;
    }
    const todayOrders = (Array.isArray(ordersData) ? ordersData : []).filter((o) => {
      if (o.status !== 'completed') return false;
      const effectiveDate = o.completed_at || o.created_at;
      const effectiveMs = effectiveDate ? new Date(effectiveDate).getTime() : NaN;
      return !Number.isNaN(effectiveMs) && effectiveMs >= startMs && effectiveMs <= endMs;
    });
    // Полная сумма (100%) проданных товаров за сегодня поступает в магазин
    const todaySales = todayOrders.reduce(
      (sum, o) => sum + (parseFloat(o.total_amount) || 0),
      0
    );

    // 3. Статусы счетов: если 5% уже отчислены (invoice.status === 'paid'), долг = 0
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
          setTodayStats({ sales: 0, debt: 0, dateLabel: getTodayBounds().dateLabel });
          setBonusTxs([]);
          setBonusTotals({ earned: 0, spent: 0 });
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
          setError(t('balancePage.loadError', 'Не удалось загрузить баланс'));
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

          // История бонусов (начисления и использования) за последние 100 операций
          const { data: txRows, error: txError } = await supabase
            .from('wallet_transactions')
            .select('id, from_type, from_id, to_type, to_id, amount, description, order_id, created_at')
            .or(
              `and(to_type.eq.user,to_id.eq.${currentUserId}),and(from_type.eq.user,from_id.eq.${currentUserId})`
            )
            .order('created_at', { ascending: false })
            .limit(100);
          if (isCancelled()) return;
          if (txError) {
            console.warn('Не удалось загрузить историю бонусов:', txError);
          }
          const list = Array.isArray(txRows) ? txRows : [];
          let earned = 0;
          let spent = 0;
          for (const tx of list) {
            const amount = parseFloat(tx.amount) || 0;
            if (tx.to_type === 'user' && tx.to_id === currentUserId) earned += amount;
            if (tx.from_type === 'user' && tx.from_id === currentUserId) spent += amount;
          }
          setBonusTxs(list);
          setBonusTotals({
            earned: Math.round(earned * 100) / 100,
            spent: Math.round(spent * 100) / 100
          });
        }
        setBalance(balanceValue);
        setError(null);
        setErrorType(null);
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (isCancelled()) return;
        console.error('❌ Xatolik:', err);
        setError(t('balancePage.loadError', 'Не удалось загрузить баланс'));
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
            <button
              type="button"
              onClick={() => navigate('/create-shop')}
              style={{
                display: 'inline-block',
                backgroundColor: '#e91e63',
                color: 'white',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: 'bold'
              }}
            >
              {t('balancePage.createShopBtn')}
            </button>
          ) : (
            <button
              type="button"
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
              🔄 {t('balancePage.retry', 'Повторить')}
            </button>
          )}
        </div>
      </div>
    );
  }

  const isSeller = currentRole === 'seller' && currentShopId;
  return (
    <div style={{ padding: '20px', maxWidth: '760px', margin: '0 auto' }}>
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
          <span style={{ fontSize: '1.1rem', color: '#495057', fontWeight: '500' }}>
            {isSeller ? t('balancePage.shopBalance') : t('balancePage.bonusBalance', 'Доступно бонусов')}
          </span>
          <strong style={{ fontSize: '1.8rem', color: isSeller ? '#e91e63' : '#2e7d32', fontWeight: '700' }}>
            {balance.toLocaleString('ru-RU')} UZS
          </strong>
        </div>
        {isSeller && (
          <div style={{
            fontSize: '0.78rem',
            color: '#8a6d3b',
            backgroundColor: '#fff8e1',
            border: '1px solid #ffe082',
            borderRadius: '8px',
            padding: '8px 10px',
            marginBottom: '14px'
          }}>
            {t('balancePage.ledgerNote', 'Внутренний реестр выручки: отражает продажи через приложение. Реальные деньги за товар поступают напрямую от покупателя; комиссия 5% списывается с привязанной карты.')}
          </div>
        )}

        {/* Блок статистики за сегодня (00:00–24:00 Ташкент) для продавца — сохранён из коммита */}
        {isSeller && (
          <div style={{
            padding: '14px 16px',
            backgroundColor: '#f8f9fa',
            borderRadius: '12px',
            border: '1px solid #e9ecef',
            marginBottom: '14px'
          }}>
            <div style={{ fontSize: '0.9rem', fontWeight: '600', color: '#495057', marginBottom: '10px' }}>
              {t('balancePage.todayTitle', 'За сегодня ({{date}}, 00:00 – 24:00)', { date: todayStats.dateLabel })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.95rem', color: '#333' }}>
                {t('balancePage.todaySalesLabel', 'Поступило за сегодня (проданные товары):')}
              </span>
              <strong style={{ fontSize: '1.05rem', color: '#198754' }}>
                {todayStats.sales.toLocaleString('ru-RU')} UZS
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.95rem', color: '#333' }}>
                {t('balancePage.todayDebtLabel', 'Долг платформе (5%):')}
              </span>
              <strong style={{ fontSize: '1.05rem', color: todayStats.debt > 0 ? '#d63384' : '#495057' }}>
                {todayStats.debt.toLocaleString('ru-RU')} UZS
              </strong>
            </div>
          </div>
        )}

        {/* Аналитика периодов (новый отдельный компонент): вчера / 7 дней / месяц / конкретный день + комиссия и чистыми */}
        {isSeller && <SellerSalesStats shopId={currentShopId} />}

        {/* Вход в кабинет «Финансы и комиссия» (только продавец) */}
        {isSeller && (
          <button
            type="button"
            onClick={() => navigate('/seller-finance')}
            style={{
              marginTop: '12px',
              width: '100%',
              padding: '10px 12px',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: '#2196f3',
              color: '#fff',
              fontWeight: 600,
              fontSize: '0.95rem',
              cursor: 'pointer'
            }}
          >
            💳 {t('balancePage.financeCabinet', 'Финансы и комиссия')}
          </button>
        )}
        {/* Подсказка о назначении бонусов (только покупатель) */}
        {!isSeller && (
          <div style={{ fontSize: '0.85rem', color: '#777' }}>
            {t('balancePage.bonusHint', 'Баллами можно оплатить заказ при оформлении')}
          </div>
        )}
      </div>

      {/* Сводка, правовая памятка и история бонусов (только покупатель) */}
      {!isSeller && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
            <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #4caf50' }}>
              <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>
                {t('balancePage.bonusEarned', '➕ Начислено за всё время')}
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: '#2e7d32' }}>
                {fmtMoney(bonusTotals.earned)} UZS
              </div>
            </div>
            <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #e91e63' }}>
              <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>
                {t('balancePage.bonusSpent', '➖ Использовано за всё время')}
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: '#d63384' }}>
                {fmtMoney(bonusTotals.spent)} UZS
              </div>
            </div>
          </div>
          <div style={{
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor: '#fff8e1',
            border: '1px solid #ffe082',
            color: '#7a5c00',
            fontSize: '0.85rem',
            marginBottom: '16px'
          }}>
            ⚖️ {t(
              'balancePage.bonusLegal',
              'Бонусные баллы не являются электронными деньгами: их нельзя пополнить, вывести или перевести другому лицу. Баллы начисляются платформой и используются только для оплаты заказов внутри сервиса.'
            )}
          </div>
          <div style={{ backgroundColor: '#fff', borderRadius: '12px', border: '1px solid #e0e0e0', boxShadow: '0 2px 8px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid #eee', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', color: '#333' }}>
                {t('balancePage.bonusHistory', 'История начислений и использования')}
              </h3>
              <button
                type="button"
                onClick={() => fetchBalance({ showSpinner: true })}
                style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid #ccc', backgroundColor: '#f8f9fa', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem', whiteSpace: 'nowrap' }}
              >
                🔄 {t('balancePage.refresh', 'Обновить')}
              </button>
            </div>
            {bonusTxs.length === 0 ? (
              <div style={{ padding: '22px', textAlign: 'center', color: '#777', fontSize: '0.9rem' }}>
                {t('balancePage.bonusHistoryEmpty', 'Операций с бонусами пока нет')}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fafafa', borderBottom: '1px solid #e0e0e0' }}>
                      <th style={{ padding: '10px 14px' }}>{t('balancePage.colType', 'Тип')}</th>
                      <th style={{ padding: '10px 14px' }}>{t('balancePage.colDescription', 'Описание')}</th>
                      <th style={{ padding: '10px 14px' }}>{t('balancePage.colAmount', 'Сумма')}</th>
                      <th style={{ padding: '10px 14px' }}>{t('balancePage.colDate', 'Дата (Ташкент)')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bonusTxs.map((tx) => {
                      const isIn = tx.to_type === 'user' && tx.to_id === currentUserId;
                      const amount = parseFloat(tx.amount) || 0;
                      return (
                        <tr key={tx.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                          <td style={{ padding: '10px 14px' }}>
                            <span style={{
                              display: 'inline-block',
                              padding: '3px 9px',
                              borderRadius: '999px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                              backgroundColor: isIn ? '#e8f5e9' : '#fdecea',
                              color: isIn ? '#2e7d32' : '#b71c1c'
                            }}>
                              {isIn ? t('balancePage.txIn', 'Начисление') : t('balancePage.txOut', 'Использование')}
                            </span>
                          </td>
                          <td style={{ padding: '10px 14px', color: '#444' }}>
                            {tx.description || (isIn ? t('balancePage.txIn', 'Начисление') : t('balancePage.txOut', 'Использование'))}
                          </td>
                          <td style={{ padding: '10px 14px', fontWeight: 700, color: isIn ? '#2e7d32' : '#d63384', whiteSpace: 'nowrap' }}>
                            {isIn ? '+' : '−'}{fmtMoney(amount)} UZS
                          </td>
                          <td style={{ padding: '10px 14px', color: '#666', whiteSpace: 'nowrap' }}>
                            {fmtDateTime(tx.created_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}