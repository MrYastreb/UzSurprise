// src/pages/PlatformBalancePage.jsx
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../utils/supabaseClient';

function getTodayBounds() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const lookback = new Date(start.getTime() - 2 * 24 * 60 * 60 * 1000);
  return {
    startMs: start.getTime(),
    endMs: end.getTime(),
    lookbackIso: lookback.toISOString(),
    dateLabel: now.toLocaleDateString('ru-RU')
  };
}

export default function PlatformBalancePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading, isAdminOrOwner } = useAuth();

  const [balance, setBalance] = useState(0);
  const [stats, setStats] = useState({ totalTransactions: 0, totalReceived: 0 });
  const [shopsSummary, setShopsSummary] = useState([]);
  const [dateLabel, setDateLabel] = useState(() => getTodayBounds().dateLabel);
  const [dataLoading, setDataLoading] = useState(true);
  const [processingShopId, setProcessingShopId] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null); // { type: 'success' | 'error', text: string }

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login');
      return;
    }

    if (!loading && !isAdminOrOwner) {
      navigate('/');
    }
  }, [user, loading, isAdminOrOwner, navigate]);

  const fetchPlatformData = useCallback(async () => {
    if (!user || !isAdminOrOwner) return;

    setDataLoading(true);
    try {
      const { startMs, endMs, lookbackIso, dateLabel: todayLabel } = getTodayBounds();
      setDateLabel(todayLabel);

      // 1. Баланс платформы
      const { data: wallet, error: walletError } = await supabase
        .from('platform_wallet')
        .select('balance')
        .single();

      if (walletError) {
        console.error('Ошибка получения баланса:', walletError);
      }

      const currentBalance = parseFloat(wallet?.balance) || 0;

      // 2. Общее количество завершённых заказов
      const { count: txCount, error: countError } = await supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'completed');

      if (countError) {
        console.error('Ошибка подсчета транзакций:', countError);
      }

      // 3. Список магазинов
      const { data: shopsData, error: shopsError } = await supabase
        .from('shops')
        .select('id, name, commission_debt')
        .order('name', { ascending: true });

      if (shopsError) {
        throw shopsError;
      }

      // 4. Заказы за последние дни (фильтруем за сегодня 00:00 - 24:00 по completed_at || created_at)
      const { data: ordersData, error: ordersError } = await supabase
        .from('orders')
        .select(
          'id, shop_id, total_amount, status, order_status, created_at, completed_at, commission_invoice_id, commission_amount, platform_fee_amount'
        )
        .gte('created_at', lookbackIso);

      if (ordersError) {
        throw ordersError;
      }

      const todayOrders = (Array.isArray(ordersData) ? ordersData : []).filter((o) => {
        const isCompleted = o.status === 'completed' || o.order_status === 'completed';
        if (!isCompleted) return false;
        const effectiveDate = o.completed_at || o.created_at;
        const ms = effectiveDate ? new Date(effectiveDate).getTime() : NaN;
        return !Number.isNaN(ms) && ms >= startMs && ms <= endMs;
      });

      // 5. Счета комиссий по магазинам
      const { data: invoicesData, error: invoicesError } = await supabase
        .from('shop_commission_invoices')
        .select('id, shop_id, total_due, paid_amount, status, created_at')
        .order('created_at', { ascending: false });

      if (invoicesError) {
        console.warn('Не удалось загрузить счета комиссий:', invoicesError);
      }

      const invoicesById = new Map();
      const latestInvoiceByShop = new Map();

      for (const inv of Array.isArray(invoicesData) ? invoicesData : []) {
        invoicesById.set(inv.id, inv);
        if (!latestInvoiceByShop.has(inv.shop_id)) {
          latestInvoiceByShop.set(inv.shop_id, inv);
        }
      }

      // 6. Агрегация по каждому магазину за сегодня
      const rows = (Array.isArray(shopsData) ? shopsData : []).map((shop) => {
        const shopTodayOrders = todayOrders.filter((o) => o.shop_id === shop.id);

        const todaySales = shopTodayOrders.reduce(
          (sum, o) => sum + (parseFloat(o.total_amount) || 0),
          0
        );

        const unpaidSales = shopTodayOrders
          .filter((o) => {
            if (!o.commission_invoice_id) return true;
            const inv = invoicesById.get(o.commission_invoice_id);
            return !inv || inv.status !== 'paid';
          })
          .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0);

        const todayDebt =
          unpaidSales > 0 ? Math.round(unpaidSales * 0.05 * 100) / 100 : 0;

        const latestInvoice = latestInvoiceByShop.get(shop.id) || null;
        const pendingInvoice = (Array.isArray(invoicesData) ? invoicesData : []).find(
          (inv) => inv.shop_id === shop.id && inv.status === 'pending'
        ) || null;

        let invoiceStatusLabel = 'Нет счёта';
        let invoiceStatusType = 'none';

        if (todayDebt > 0 || pendingInvoice) {
          invoiceStatusLabel = pendingInvoice ? 'Ожидает оплаты' : 'Не выставлен';
          invoiceStatusType = 'unpaid';
        } else if (shopTodayOrders.length > 0 || latestInvoice?.status === 'paid') {
          invoiceStatusLabel = 'Оплачен';
          invoiceStatusType = 'paid';
        }

        return {
          shopId: shop.id,
          shopName: shop.name || 'Без названия',
          ordersCount: shopTodayOrders.length,
          todaySales,
          todayDebt,
          pendingInvoiceId: pendingInvoice?.id || null,
          invoiceStatusLabel,
          invoiceStatusType
        };
      });

      setBalance(currentBalance);
      setStats({
        totalTransactions: txCount || 0,
        totalReceived: currentBalance
      });
      setShopsSummary(rows);
    } catch (err) {
      console.error('Ошибка загрузки данных платформы:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Ошибка загрузки данных платформы'
      });
    } finally {
      setDataLoading(false);
    }
  }, [user, isAdminOrOwner]);

  useEffect(() => {
    fetchPlatformData();
  }, [fetchPlatformData]);

  const handleCreateAndPayInvoice = async (row) => {
    if (processingShopId) return;
    setProcessingShopId(row.shopId);
    setStatusMessage(null);

    try {
      let invoiceId = row.pendingInvoiceId;

      // Если незакрытого счёта нет — создаём через RPC create_commission_invoice
      if (!invoiceId) {
        const { data: createdInvoice, error: rpcError } = await supabase.rpc(
          'create_commission_invoice',
          { p_shop_id: row.shopId }
        );

        if (rpcError) {
          throw new Error(rpcError.message || 'Не удалось создать счёт комиссии');
        }

        const invoiceRecord = Array.isArray(createdInvoice) ? createdInvoice[0] : createdInvoice;
        invoiceId = invoiceRecord?.id;

        if (!invoiceId) {
          throw new Error('Функция create_commission_invoice не вернула ID счёта');
        }
      }

      // Оплачиваем счёт через API ATMOS
      const response = await fetch('/api/atmos/charge-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice_id: invoiceId })
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result?.status === 0 || result?.error) {
        throw new Error(result?.message || result?.error || `Ошибка оплаты счёта (${response.status})`);
      }

      setStatusMessage({
        type: 'success',
        text: `Счёт по магазину «${row.shopName}» создан и оплачен (${invoiceId})`
      });

      await fetchPlatformData();
    } catch (err) {
      console.error('Ошибка при создании и оплате счёта:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Не удалось создать и оплатить счёт'
      });
    } finally {
      setProcessingShopId(null);
    }
  };

  if (loading || dataLoading) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>{t('platformBalancePage.loading')}</div>;
  }

  if (!isAdminOrOwner) {
    return <div>{t('platformBalancePage.accessDenied')}</div>;
  }

  const totalTodaySales = shopsSummary.reduce((sum, r) => sum + r.todaySales, 0);
  const totalTodayDebt = shopsSummary.reduce((sum, r) => sum + r.todayDebt, 0);

  return (
    <div style={{ padding: '20px', maxWidth: '1000px', margin: '0 auto' }}>
      <h1 style={{ marginBottom: '24px', textAlign: 'center' }}>{t('platformBalancePage.title')}</h1>

      <div
        style={{
          padding: '28px',
          backgroundColor: '#e8f5e9',
          borderRadius: '12px',
          textAlign: 'center',
          marginBottom: '24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
        }}
      >
        <div style={{ fontSize: '1.15rem', color: '#555', marginBottom: '8px' }}>
          {t('platformBalancePage.currentBalance')}
        </div>
        <div
          style={{
            fontSize: '2.8rem',
            color: '#2e7d32',
            fontWeight: 'bold',
            margin: '8px 0'
          }}
        >
          {balance?.toLocaleString('ru-RU')} UZS
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '16px',
          marginBottom: '28px'
        }}
      >
        <div
          style={{
            padding: '18px',
            backgroundColor: '#f5f5f5',
            borderRadius: '10px',
            textAlign: 'center'
          }}
        >
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '8px' }}>
            {t('platformBalancePage.totalTransactions')}
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#1976d2' }}>
            {stats.totalTransactions}
          </div>
        </div>

        <div
          style={{
            padding: '18px',
            backgroundColor: '#f5f5f5',
            borderRadius: '10px',
            textAlign: 'center'
          }}
        >
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '8px' }}>
            Продажи за сегодня ({dateLabel})
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#2e7d32' }}>
            {totalTodaySales.toLocaleString('ru-RU')} UZS
          </div>
        </div>

        <div
          style={{
            padding: '18px',
            backgroundColor: '#f5f5f5',
            borderRadius: '10px',
            textAlign: 'center'
          }}
        >
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '8px' }}>
            Долг за сегодня (5%)
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: totalTodayDebt > 0 ? '#d63384' : '#388e3c' }}>
            {totalTodayDebt.toLocaleString('ru-RU')} UZS
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          style={{
            padding: '14px 18px',
            borderRadius: '10px',
            marginBottom: '20px',
            backgroundColor: statusMessage.type === 'success' ? '#e8f5e9' : '#fdecea',
            color: statusMessage.type === 'success' ? '#1b5e20' : '#b71c1c',
            border: `1px solid ${statusMessage.type === 'success' ? '#a5d6a7' : '#f5c6cb'}`
          }}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Сводная таблица по магазинам за сегодня */}
      <div
        style={{
          backgroundColor: '#fff',
          borderRadius: '12px',
          border: '1px solid #e0e0e0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          overflowX: 'auto'
        }}
      >
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #eee',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap'
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>
            Магазины за сегодня ({dateLabel}, 00:00 – 24:00)
          </h2>
          <button
            type="button"
            onClick={fetchPlatformData}
            disabled={Boolean(processingShopId)}
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #ccc',
              backgroundColor: '#f8f9fa',
              cursor: 'pointer',
              fontWeight: '600'
            }}
          >
            🔄 Обновить
          </button>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={{ backgroundColor: '#fafafa', borderBottom: '1px solid #e0e0e0' }}>
              <th style={{ padding: '12px 16px' }}>Магазин</th>
              <th style={{ padding: '12px 16px' }}>Заказов</th>
              <th style={{ padding: '12px 16px' }}>Продажи за сегодня</th>
              <th style={{ padding: '12px 16px' }}>Долг (5%)</th>
              <th style={{ padding: '12px 16px' }}>Статус</th>
              <th style={{ padding: '12px 16px', textAlign: 'right' }}>Действие</th>
            </tr>
          </thead>
          <tbody>
            {shopsSummary.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#777' }}>
                  Магазины не найдены
                </td>
              </tr>
            ) : (
              shopsSummary.map((row) => {
                const canSettle = row.todayDebt > 0 || Boolean(row.pendingInvoiceId);
                const isBusy = processingShopId === row.shopId;

                return (
                  <tr key={row.shopId} style={{ borderBottom: '1px solid #f0f0f0' }}>
                    <td style={{ padding: '12px 16px', fontWeight: '600' }}>{row.shopName}</td>
                    <td style={{ padding: '12px 16px' }}>{row.ordersCount}</td>
                    <td style={{ padding: '12px 16px', color: '#2e7d32', fontWeight: '600' }}>
                      {row.todaySales.toLocaleString('ru-RU')} UZS
                    </td>
                    <td
                      style={{
                        padding: '12px 16px',
                        fontWeight: '700',
                        color: row.todayDebt > 0 ? '#d63384' : '#555'
                      }}
                    >
                      {row.todayDebt.toLocaleString('ru-RU')} UZS
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '0.82rem',
                          fontWeight: '600',
                          backgroundColor:
                            row.invoiceStatusType === 'paid'
                              ? '#e8f5e9'
                              : row.invoiceStatusType === 'unpaid'
                              ? '#fff3e0'
                              : '#f1f3f5',
                          color:
                            row.invoiceStatusType === 'paid'
                              ? '#2e7d32'
                              : row.invoiceStatusType === 'unpaid'
                              ? '#e65100'
                              : '#666'
                        }}
                      >
                        {row.invoiceStatusLabel}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <button
                        type="button"
                        disabled={!canSettle || isBusy}
                        onClick={() => handleCreateAndPayInvoice(row)}
                        style={{
                          padding: '8px 14px',
                          borderRadius: '8px',
                          border: 'none',
                          fontWeight: '600',
                          cursor: !canSettle || isBusy ? 'not-allowed' : 'pointer',
                          backgroundColor: !canSettle ? '#e9ecef' : '#e91e63',
                          color: !canSettle ? '#868e96' : '#fff',
                          opacity: isBusy ? 0.7 : 1
                        }}
                      >
                        {isBusy ? 'Обработка...' : 'Создать и оплатить счёт'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}