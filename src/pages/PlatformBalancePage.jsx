// src/pages/PlatformBalancePage.jsx
// Финансовая модель: баланс = полученная комиссия; долг = невыставленное + неоплаченные счета;
// оплаты только через create_commission_invoice / pay_commission_invoice (серверные функции).
import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../utils/supabaseClient';

const SETTLEMENT_TIMEOUT_MS = 15000;
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const LIVE_INVOICE_STATUSES = ['pending', 'unpaid', 'processing', 'partially_paid'];

const INVOICE_BADGE = {
  pending: { label: 'Выставлен', type: 'unpaid' },
  unpaid: { label: 'Выставлен', type: 'unpaid' },
  processing: { label: 'В обработке', type: 'unpaid' },
  partially_paid: { label: 'Частично оплачен', type: 'unpaid' },
  paid: { label: 'Оплачен', type: 'paid' },
  failed: { label: 'Ошибка оплаты', type: 'error' },
  overdue: { label: 'Просрочен', type: 'unpaid' },
  cancelled: { label: 'Аннулирован', type: 'none' }
};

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

function feeOf(order) {
  const c = parseFloat(order.commission_amount);
  if (!Number.isNaN(c) && c > 0) return c;
  const p = parseFloat(order.platform_fee_amount);
  if (!Number.isNaN(p) && p > 0) return p;
  const total = parseFloat(order.total_amount) || 0;
  const rate = parseFloat(order.commission_rate) || 0.05;
  return Math.round(total * rate * 100) / 100;
}

function readStoredAccessToken() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const storageKey = Object.keys(window.localStorage).find(
      (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
    );
    if (!storageKey) return null;
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.access_token === 'string' && parsed.access_token) {
      return parsed.access_token;
    }
    if (Array.isArray(parsed) && typeof parsed[0]?.access_token === 'string') {
      return parsed[0].access_token;
    }
  } catch {
    // Используем anon key при недоступности localStorage
  }
  return null;
}

async function callRpcDirect(fnName, payload) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Не заданы VITE_SUPABASE_URL или VITE_SUPABASE_ANON_KEY');
  }
  const accessToken = readStoredAccessToken() || SUPABASE_ANON_KEY;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const text = await response.text().catch(() => '');
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!response.ok) {
    const errMsg =
      typeof parsed === 'object' && parsed !== null
        ? parsed.message || parsed.error || JSON.stringify(parsed)
        : text || response.statusText;
    throw new Error(`HTTP ${response.status}: ${errMsg}`);
  }
  return parsed;
}

async function fetchPlatformWalletBalance() {
  const { data, error } = await supabase
    .from('platform_wallet')
    .select('id, balance')
    .order('id', { ascending: true })
    .limit(1);
  if (error) {
    throw error;
  }
  const row = Array.isArray(data) ? data[0] : data;
  return parseFloat(row?.balance) || 0;
}

export default function PlatformBalancePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading, isAdminOrOwner } = useAuth();
  const [balance, setBalance] = useState(0);
  const [stats, setStats] = useState({ totalTransactions: 0, totalUninvoiced: 0 });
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

      let currentBalance = 0;
      try {
        currentBalance = await fetchPlatformWalletBalance();
      } catch (walletError) {
        console.error('Ошибка получения баланса:', walletError);
      }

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

      // Заказы за сегодня (по дате завершения) для операционных карточек
      const { data: ordersData, error: ordersError } = await supabase
        .from('orders')
        .select(
          'id, shop_id, total_amount, status, created_at, completed_at, commission_invoice_id, commission_amount, platform_fee_amount, commission_rate'
        )
        .gte('created_at', lookbackIso);
      if (ordersError) {
        throw ordersError;
      }
      const todayOrders = (Array.isArray(ordersData) ? ordersData : []).filter((o) => {
        if (o.status !== 'completed') return false;
        const effectiveDate = o.completed_at || o.created_at;
        return isWithinRange(effectiveDate, startMs, endMs);
      });

      // Невыставленный долг за ВСЕ время: completed без счёта
      const { data: uninvoicedData, error: uninvoicedError } = await supabase
        .from('orders')
        .select(
          'shop_id, total_amount, commission_rate, commission_amount, platform_fee_amount, created_at, completed_at'
        )
        .eq('status', 'completed')
        .is('commission_invoice_id', null);
      if (uninvoicedError) {
        console.warn('Не удалось загрузить невыставленные заказы:', uninvoicedError);
      }
      const uninvoicedOrders = Array.isArray(uninvoicedData) ? uninvoicedData : [];

      // Все инвойсы без фильтров: бейджи и живые счета
      const { data: invoicesData, error: invoicesError } = await supabase
        .from('shop_commission_invoices')
        .select('id, shop_id, total_due, paid_amount, status, paid_at, created_at')
        .order('created_at', { ascending: false });
      if (invoicesError) {
        console.warn('Не удалось загрузить счета комиссий:', invoicesError);
      }
      const allInvoices = Array.isArray(invoicesData) ? invoicesData : [];

      const uninvoicedByShop = new Map();
      const uninvoicedTodayByShop = new Map();
      for (const o of uninvoicedOrders) {
        const fee = feeOf(o);
        uninvoicedByShop.set(o.shop_id, (uninvoicedByShop.get(o.shop_id) || 0) + fee);
        const effectiveDate = o.completed_at || o.created_at;
        if (isWithinRange(effectiveDate, startMs, endMs)) {
          uninvoicedTodayByShop.set(o.shop_id, (uninvoicedTodayByShop.get(o.shop_id) || 0) + fee);
        }
      }

      const liveByShop = new Map();
      const paidTodayByShop = new Map();
      const hasPaidByShop = new Map();
      for (const inv of allInvoices) {
        if (LIVE_INVOICE_STATUSES.includes(inv.status) && !liveByShop.has(inv.shop_id)) {
          liveByShop.set(inv.shop_id, inv);
        }
        if (inv.status === 'paid') {
          hasPaidByShop.set(inv.shop_id, true);
          if (isWithinRange(inv.paid_at, startMs, endMs)) {
            paidTodayByShop.set(
              inv.shop_id,
              (paidTodayByShop.get(inv.shop_id) || 0) + (parseFloat(inv.paid_amount) || 0)
            );
          }
        }
      }

      const rows = (Array.isArray(shopsData) ? shopsData : []).map((shop) => {
        const shopTodayOrders = todayOrders.filter((o) => o.shop_id === shop.id);
        const todaySales = shopTodayOrders.reduce(
          (sum, o) => sum + (parseFloat(o.total_amount) || 0),
          0
        );
        const uninvoicedDebt = Math.round((uninvoicedByShop.get(shop.id) || 0) * 100) / 100;
        const live = liveByShop.get(shop.id) || null;
        const liveRest = live
          ? Math.max(0, Math.round(((parseFloat(live.total_due) || 0) - (parseFloat(live.paid_amount) || 0)) * 100) / 100)
          : 0;
        let badge;
        if (live) {
          badge = INVOICE_BADGE[live.status] || { label: live.status, type: 'none' };
        } else if (uninvoicedDebt > 0) {
          badge = { label: 'Не выставлен', type: 'unpaid' };
        } else if (hasPaidByShop.get(shop.id)) {
          badge = { label: 'Оплачен', type: 'paid' };
        } else {
          badge = { label: 'Нет счёта', type: 'none' };
        }
        return {
          shopId: shop.id,
          shopName: shop.name || 'Без названия',
          ordersCount: shopTodayOrders.length,
          todaySales,
          todayDebt: Math.round((uninvoicedTodayByShop.get(shop.id) || 0) * 100) / 100,
          commissionDebt: Math.round((parseFloat(shop.commission_debt) || 0) * 100) / 100,
          uninvoicedDebt,
          liveInvoice: live,
          liveRest,
          paidToday: Math.round((paidTodayByShop.get(shop.id) || 0) * 100) / 100,
          badgeLabel: badge.label,
          badgeType: badge.type
        };
      });

      const totalUninvoiced = Math.round(
        Array.from(uninvoicedByShop.values()).reduce((s, v) => s + v, 0) * 100
      ) / 100;

      setBalance(currentBalance);
      setStats({
        totalTransactions: txCount || 0,
        totalUninvoiced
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

  const handleCreateInvoice = async (row) => {
    if (processingShopId) return;
    setProcessingShopId(row.shopId);
    setStatusMessage(null);
    try {
      const created = await withTimeout(
        callRpcDirect('create_commission_invoice', { p_shop_id: row.shopId }),
        SETTLEMENT_TIMEOUT_MS
      );
      const record = Array.isArray(created) ? created[0] : created;
      setStatusMessage({
        type: 'success',
        text: `Счёт для «${row.shopName}» создан на ${(parseFloat(record?.total_due) || 0).toLocaleString('ru-RU')} UZS (статус: выставлен)`
      });
      await fetchPlatformData({ showSpinner: false });
    } catch (err) {
      console.error('Ошибка создания счёта:', err);
      setStatusMessage({ type: 'error', text: err?.message || 'Не удалось создать счёт' });
    } finally {
      setProcessingShopId(null);
    }
  };

  const handlePayInvoice = async (row) => {
    if (processingShopId || !row.liveInvoice) return;
    setProcessingShopId(row.shopId);
    setStatusMessage(null);
    try {
      const updated = await withTimeout(
        callRpcDirect('pay_commission_invoice', {
          p_invoice_id: row.liveInvoice.id,
          p_amount: row.liveRest
        }),
        SETTLEMENT_TIMEOUT_MS
      );
      const record = Array.isArray(updated) ? updated[0] : updated;
      setStatusMessage({
        type: 'success',
        text: `Оплата по счёту «${row.shopName}» проведена на ${row.liveRest.toLocaleString('ru-RU')} UZS (статус: ${record?.status || 'paid'})`
      });
      await fetchPlatformData({ showSpinner: false });
    } catch (err) {
      console.error('Ошибка оплаты счёта:', err);
      setStatusMessage({ type: 'error', text: err?.message || 'Не удалось оплатить счёт' });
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

  const badgeStyle = (type) => ({
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '999px',
    fontSize: '0.82rem',
    fontWeight: '600',
    whiteSpace: 'nowrap',
    backgroundColor:
      type === 'paid' ? '#e8f5e9' : type === 'unpaid' ? '#fff3e0' : type === 'error' ? '#fdecea' : '#f1f3f5',
    color:
      type === 'paid' ? '#2e7d32' : type === 'unpaid' ? '#e65100' : type === 'error' ? '#b71c1c' : '#666'
  });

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
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '16px',
          marginBottom: '28px'
        }}
      >
        <div style={{ padding: '18px', backgroundColor: '#f5f5f5', borderRadius: '10px', textAlign: 'center' }}>
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '8px' }}>
            {t('platformBalancePage.totalTransactions')}
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#1976d2' }}>
            {stats.totalTransactions}
          </div>
        </div>
        <div style={{ padding: '18px', backgroundColor: '#f5f5f5', borderRadius: '10px', textAlign: 'center' }}>
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '8px' }}>
            Продажи за сегодня ({dateLabel})
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 'bold', color: '#2e7d32' }}>
            {totalTodaySales.toLocaleString('ru-RU')} UZS
          </div>
        </div>
        <div style={{ padding: '18px', backgroundColor: '#f5f5f5', borderRadius: '10px', textAlign: 'center' }}>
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
        <div style={{ padding: '18px', backgroundColor: '#f5f5f5', borderRadius: '10px', textAlign: 'center' }}>
          <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '8px' }}>
            Не выставлено (всё время)
          </div>
          <div
            style={{
              fontSize: '1.8rem',
              fontWeight: 'bold',
              color: stats.totalUninvoiced > 0 ? '#d63384' : '#388e3c'
            }}
          >
            {stats.totalUninvoiced.toLocaleString('ru-RU')} UZS
          </div>
        </div>
        <div style={{ padding: '18px', backgroundColor: '#f5f5f5', borderRadius: '10px', textAlign: 'center' }}>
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
              <th style={{ padding: '12px 16px' }}>Долг за сегодня (5%)</th>
              <th style={{ padding: '12px 16px' }}>Долг магазина</th>
              <th style={{ padding: '12px 16px' }}>Оплачено сегодня</th>
              <th style={{ padding: '12px 16px' }}>Статус</th>
              <th style={{ padding: '12px 16px', textAlign: 'right' }}>Действие</th>
            </tr>
          </thead>
          <tbody>
            {shopsSummary.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: '24px', textAlign: 'center', color: '#777' }}>
                  Магазины не найдены
                </td>
              </tr>
            ) : (
              shopsSummary.map((row) => {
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
                    <td
                      style={{
                        padding: '12px 16px',
                        fontWeight: '700',
                        color: row.commissionDebt > 0 ? '#d63384' : '#555'
                      }}
                    >
                      {row.commissionDebt.toLocaleString('ru-RU')} UZS
                    </td>
                    <td style={{ padding: '12px 16px', color: '#2e7d32', fontWeight: '600' }}>
                      {row.paidToday.toLocaleString('ru-RU')} UZS
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={badgeStyle(row.badgeType)}>{row.badgeLabel}</span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      {row.liveInvoice ? (
                        <button
                          type="button"
                          disabled={isBusy || row.liveRest <= 0}
                          onClick={() => handlePayInvoice(row)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            fontWeight: '600',
                            fontSize: '0.88rem',
                            whiteSpace: 'nowrap',
                            cursor: isBusy || row.liveRest <= 0 ? 'not-allowed' : 'pointer',
                            backgroundColor: '#2e7d32',
                            color: '#fff',
                            opacity: isBusy ? 0.7 : 1
                          }}
                        >
                          {isBusy ? 'Обработка...' : `Оплатить остаток ${row.liveRest.toLocaleString('ru-RU')} UZS`}
                        </button>
                      ) : row.uninvoicedDebt > 0 ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCreateInvoice(row)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            fontWeight: '600',
                            fontSize: '0.88rem',
                            whiteSpace: 'nowrap',
                            cursor: isBusy ? 'not-allowed' : 'pointer',
                            backgroundColor: '#e91e63',
                            color: '#fff',
                            opacity: isBusy ? 0.7 : 1
                          }}
                        >
                          {isBusy ? 'Обработка...' : `Создать счёт ${row.uninvoicedDebt.toLocaleString('ru-RU')} UZS`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          style={{
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            fontWeight: '600',
                            fontSize: '0.88rem',
                            whiteSpace: 'nowrap',
                            cursor: 'not-allowed',
                            backgroundColor: '#e9ecef',
                            color: '#868e96'
                          }}
                        >
                          Создать и оплатить счёт
                        </button>
                      )}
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