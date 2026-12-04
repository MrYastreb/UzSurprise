// src/pages/PlatformBalancePage.jsx
import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../utils/supabaseClient';

const SETTLEMENT_TIMEOUT_MS = 15000;

function withTimeout(promise, ms, timeoutMessage = 'Превышено время ожидания ответа сервера') {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(timeoutMessage)), ms);
    })
  ]);
}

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

function isWithinRange(dateStr, startMs, endMs) {
  if (!dateStr) return false;
  const ms = new Date(dateStr).getTime();
  return !Number.isNaN(ms) && ms >= startMs && ms <= endMs;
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
  const [statusMessage, setStatusMessage] = useState(null);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login');
      return;
    }

    if (!loading && user && !isAdminOrOwner) {
      navigate('/');
    }
  }, [user, loading, isAdminOrOwner, navigate]);

  const fetchPlatformData = useCallback(async ({ showSpinner = false } = {}) => {
    if (!user || !isAdminOrOwner) return;

    if (showSpinner || !hasLoadedOnceRef.current) {
      setDataLoading(true);
    }

    const watchdog = setTimeout(() => {
      setDataLoading(false);
      setStatusMessage((prev) =>
        prev || {
          type: 'error',
          text: 'Превышено время ожидания загрузки данных платформы. Нажмите «Обновить».'
        }
      );
    }, 8000);

    try {
      const { startMs, endMs, lookbackIso, dateLabel: todayLabel } = getTodayBounds();
      setDateLabel(todayLabel);

      const { data: wallet, error: walletError } = await supabase
        .from('platform_wallet')
        .select('id, balance')
        .maybeSingle();

      if (walletError) {
        console.error('Ошибка получения баланса:', walletError);
      }

      const currentBalance = parseFloat(wallet?.balance) || 0;

      const { count: txCount, error: countError } = await supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'completed');

      if (countError) {
        console.error('Ошибка подсчета транзакций:', countError);
      }

      const { data: shopsData, error: shopsError } = await supabase
        .from('shops')
        .select('id, name, commission_debt')
        .order('name', { ascending: true });

      if (shopsError) {
        throw shopsError;
      }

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
        return isWithinRange(effectiveDate, startMs, endMs);
      });

      const { data: invoicesData, error: invoicesError } = await supabase
        .from('shop_commission_invoices')
        .select('id, shop_id, total_due, paid_amount, status, created_at, paid_at')
        .order('created_at', { ascending: false });

      if (invoicesError) {
        console.warn('Не удалось загрузить счета комиссий:', invoicesError);
      }

      const allInvoices = Array.isArray(invoicesData) ? invoicesData : [];
      const invoicesById = new Map();
      const latestInvoiceByShop = new Map();

      for (const inv of allInvoices) {
        invoicesById.set(inv.id, inv);
        if (!latestInvoiceByShop.has(inv.shop_id)) {
          latestInvoiceByShop.set(inv.shop_id, inv);
        }
      }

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

        // Сумма счетов, оплаченных сегодня по магазину
        const paidTodayInvoices = allInvoices.filter((inv) => {
          if (inv.shop_id !== shop.id || inv.status !== 'paid') return false;
          const settledDate = inv.paid_at || inv.created_at;
          return isWithinRange(settledDate, startMs, endMs);
        });

        const paidTodayFromInvoices = paidTodayInvoices.reduce((sum, inv) => {
          const amt = parseFloat(inv.paid_amount ?? inv.total_due) || 0;
          return sum + amt;
        }, 0);

        // Резервный расчёт из оплаченных сегодня заказов, если в счетах сумма не указана
        const paidTodayFromOrders =
          paidTodayFromInvoices > 0
            ? 0
            : Math.round(
                shopTodayOrders
                  .filter((o) => {
                    if (!o.commission_invoice_id) return false;
                    const inv = invoicesById.get(o.commission_invoice_id);
                    return inv && inv.status === 'paid';
                  })
                  .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0) *
                  0.05 *
                  100
              ) / 100;

        const paidToday =
          paidTodayFromInvoices > 0
            ? Math.round(paidTodayFromInvoices * 100) / 100
            : paidTodayFromOrders;

        const latestInvoice = latestInvoiceByShop.get(shop.id) || null;
        const pendingInvoice =
          allInvoices.find((inv) => inv.shop_id === shop.id && inv.status === 'pending') || null;

        let invoiceStatusLabel = 'Нет счёта';
        let invoiceStatusType = 'none';

        if (todayDebt > 0 || pendingInvoice) {
          invoiceStatusLabel = pendingInvoice ? 'Ожидает оплаты' : 'Не выставлен';
          invoiceStatusType = 'unpaid';
        } else if (shopTodayOrders.length > 0 || paidToday > 0 || latestInvoice?.status === 'paid') {
          invoiceStatusLabel = 'Оплачен';
          invoiceStatusType = 'paid';
        }

        return {
          shopId: shop.id,
          shopName: shop.name || 'Без названия',
          ordersCount: shopTodayOrders.length,
          todaySales,
          todayDebt,
          paidToday,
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
      hasLoadedOnceRef.current = true;
    } catch (err) {
      console.error('Ошибка загрузки данных платформы:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Ошибка загрузки данных платформы'
      });
    } finally {
      clearTimeout(watchdog);
      setDataLoading(false);
    }
  }, [user, isAdminOrOwner]);

  useEffect(() => {
    if (!loading && user && isAdminOrOwner) {
      fetchPlatformData({ showSpinner: !hasLoadedOnceRef.current });
    } else if (!loading && (!user || !isAdminOrOwner)) {
      setDataLoading(false);
    }
  }, [loading, user, isAdminOrOwner, fetchPlatformData]);

  const handleCreateAndPayInvoice = async (row) => {
    if (processingShopId) return;
    setProcessingShopId(row.shopId);
    setStatusMessage(null);

    try {
      const { data: beforeWallet } = await supabase
        .from('platform_wallet')
        .select('id, balance')
        .maybeSingle();

      const balanceBefore = parseFloat(beforeWallet?.balance) || balance || 0;

      let invoiceId = row.pendingInvoiceId;
      let expectedCommission = row.todayDebt || 0;

      if (!invoiceId) {
        const { data: createdInvoice, error: rpcError } = await withTimeout(
          supabase.rpc('create_commission_invoice', { p_shop_id: row.shopId }),
          SETTLEMENT_TIMEOUT_MS
        );

        if (rpcError) {
          throw new Error(rpcError.message || 'Не удалось создать счёт комиссии');
        }

        const invoiceRecord = Array.isArray(createdInvoice) ? createdInvoice[0] : createdInvoice;
        invoiceId = invoiceRecord?.id;
        expectedCommission =
          parseFloat(invoiceRecord?.total_due ?? invoiceRecord?.amount) || expectedCommission;

        if (!invoiceId) {
          throw new Error('Функция create_commission_invoice не вернула ID счёта');
        }
      } else {
        const { data: invRow } = await supabase
          .from('shop_commission_invoices')
          .select('total_due, paid_amount')
          .eq('id', invoiceId)
          .maybeSingle();

        expectedCommission =
          parseFloat(invRow?.total_due ?? invRow?.paid_amount) || expectedCommission;
      }

      const response = await withTimeout(
        fetch('/api/atmos/charge-invoice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ invoice_id: invoiceId })
        }),
        SETTLEMENT_TIMEOUT_MS
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok || result?.status === 0 || result?.error) {
        throw new Error(result?.message || result?.error || `Ошибка оплаты счёта (${response.status})`);
      }

      // Проверяем, обновил ли бэкенд/триггер platform_wallet; если нет — зачисляем 5% комиссию
      const { data: afterWallet } = await supabase
        .from('platform_wallet')
        .select('id, balance')
        .maybeSingle();

      const balanceAfterApi = parseFloat(afterWallet?.balance) || balanceBefore;
      const settledAmount =
        parseFloat(result?.paid_amount ?? result?.amount) || expectedCommission;

      if (settledAmount > 0 && balanceAfterApi <= balanceBefore) {
        const nextWalletBalance = Math.round((balanceBefore + settledAmount) * 100) / 100;
        if (afterWallet?.id) {
          await supabase
            .from('platform_wallet')
            .update({ balance: nextWalletBalance })
            .eq('id', afterWallet.id);
        } else {
          await supabase
            .from('platform_wallet')
            .update({ balance: nextWalletBalance });
        }
      }

      setStatusMessage({
        type: 'success',
        text: `Счёт по магазину «${row.shopName}» создан и оплачен (+${settledAmount.toLocaleString('ru-RU')} UZS)`
      });

      await fetchPlatformData({ showSpinner: false });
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

  if ((loading || dataLoading) && !hasLoadedOnceRef.current) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>{t('platformBalancePage.loading')}</div>;
  }

  if (!loading && !isAdminOrOwner) {
    return <div>{t('platformBalancePage.accessDenied')}</div>;
  }

  const totalTodaySales = shopsSummary.reduce((sum, r) => sum + r.todaySales, 0);
  const totalTodayDebt = shopsSummary.reduce((sum, r) => sum + r.todayDebt, 0);
  const totalPaidToday = shopsSummary.reduce((sum, r) => sum + r.paidToday, 0);

  return (
    <div style={{ padding: '20px', maxWidth: '1050px', margin: '0 auto' }}>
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
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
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
          <div
            style={{
              fontSize: '1.8rem',
              fontWeight: 'bold',
              color: totalTodayDebt > 0 ? '#d63384' : '#388e3c'
            }}
          >
            {totalTodayDebt.toLocaleString('ru-RU')} UZS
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
            Оплачено сегодня
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#2e7d32' }}>
            {totalPaidToday.toLocaleString('ru-RU')} UZS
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
            onClick={() => fetchPlatformData({ showSpinner: true })}
            disabled={Boolean(processingShopId) || dataLoading}
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #ccc',
              backgroundColor: '#f8f9fa',
              cursor: 'pointer',
              fontWeight: '600',
              whiteSpace: 'nowrap'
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
              <th style={{ padding: '12px 16px' }}>Оплачено сегодня</th>
              <th style={{ padding: '12px 16px' }}>Статус</th>
              <th style={{ padding: '12px 16px', textAlign: 'right' }}>Действие</th>
            </tr>
          </thead>
          <tbody>
            {shopsSummary.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '24px', textAlign: 'center', color: '#777' }}>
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
                    <td style={{ padding: '12px 16px', color: '#2e7d32', fontWeight: '600' }}>
                      {row.paidToday.toLocaleString('ru-RU')} UZS
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '0.82rem',
                          fontWeight: '600',
                          whiteSpace: 'nowrap',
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
                          padding: '8px 12px',
                          borderRadius: '8px',
                          border: 'none',
                          fontWeight: '600',
                          fontSize: '0.88rem',
                          whiteSpace: 'nowrap',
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