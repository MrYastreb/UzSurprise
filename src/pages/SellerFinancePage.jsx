// src/pages/SellerFinancePage.jsx
// Кабинет продавца «Финансы и комиссия»: полностью на i18n (t(key, default RU)).
import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../utils/supabaseClient';

const TZ = 'Asia/Tashkent';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const SETTLEMENT_TIMEOUT_MS = 15000;

const LIVE_INVOICE_STATUSES = ['pending', 'unpaid', 'processing', 'partially_paid', 'overdue'];

const INVOICE_BADGE = {
  pending: { type: 'unpaid', key: 'badgePending', def: 'Выставлен' },
  unpaid: { type: 'unpaid', key: 'badgePending', def: 'Выставлен' },
  processing: { type: 'unpaid', key: 'badgeProcessing', def: 'В обработке' },
  partially_paid: { type: 'unpaid', key: 'badgePartially', def: 'Частично оплачен' },
  paid: { type: 'paid', key: 'badgePaid', def: 'Оплачен' },
  failed: { type: 'error', key: 'badgeFailed', def: 'Ошибка оплаты' },
  overdue: { type: 'unpaid', key: 'badgeOverdue', def: 'Просрочен' },
  cancelled: { type: 'none', key: 'badgeCancelled', def: 'Аннулирован' }
};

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

function feeOfOrder(order) {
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
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const storageKey = Object.keys(window.localStorage).find(
      (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
    );
    if (!storageKey) return null;
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.access_token === 'string' && parsed.access_token) return parsed.access_token;
    if (Array.isArray(parsed) && typeof parsed[0]?.access_token === 'string') return parsed[0].access_token;
  } catch {
    // anon key fallback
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
    try { parsed = JSON.parse(text); } catch { parsed = text; }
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

function withTimeout(promise, ms, message = 'Превышено время ожидания ответа сервера') {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms);
    })
  ]);
}

export default function SellerFinancePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [shops, setShops] = useState([]);
  const [activeShopId, setActiveShopId] = useState(null);
  const [summary, setSummary] = useState({
    turnover: 0,
    commission: 0,
    completedCount: 0,
    paidTotal: 0,
    liveRest: 0
  });
  const [invoices, setInvoices] = useState([]);
  const [eventsByInvoice, setEventsByInvoice] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | error
  const [processingInvoiceId, setProcessingInvoiceId] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);
  // Привязка карты
  const [showBindModal, setShowBindModal] = useState(false);
  const [bindStep, setBindStep] = useState('card'); // 'card' | 'otp'
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [bindSession, setBindSession] = useState(null);
  const [bindProcessing, setBindProcessing] = useState(false);
  const [bindMessage, setBindMessage] = useState(null);
  const mountedRef = useRef(true);

  const activeShop = shops.find((s) => s.id === activeShopId) || null;

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setState('loading');
      const { data: shopsData, error: shopsError } = await supabase
        .from('shops')
        .select('id, name, commission_debt, is_visible, atmos_card_mask')
        .eq('owner_id', user.id)
        .order('name', { ascending: true });
      if (shopsError) throw shopsError;
      const ownShops = Array.isArray(shopsData) ? shopsData : [];
      if (!mountedRef.current) return;
      setShops(ownShops);
      if (ownShops.length === 0) {
        setState('ready');
        return;
      }
      const shopId = ownShops.some((s) => s.id === activeShopId)
        ? activeShopId
        : ownShops[0].id;
      setActiveShopId(shopId);

      const { data: ordersData, error: ordersError } = await supabase
        .from('orders')
        .select('total_amount, commission_amount, platform_fee_amount, commission_rate, status, completed_at')
        .eq('shop_id', shopId)
        .eq('status', 'completed');
      if (ordersError) throw ordersError;
      const completed = Array.isArray(ordersData) ? ordersData : [];
      const turnover = completed.reduce((s, o) => s + (parseFloat(o.total_amount) || 0), 0);
      const commission = completed.reduce((s, o) => s + feeOfOrder(o), 0);

      const { data: invoicesData, error: invoicesError } = await supabase
        .from('shop_commission_invoices')
        .select('id, shop_id, total_due, paid_amount, status, paid_at, created_at')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false });
      if (invoicesError) throw invoicesError;
      const invList = Array.isArray(invoicesData) ? invoicesData : [];
      const paidTotal = invList.reduce((s, i) => s + (parseFloat(i.paid_amount) || 0), 0);
      const liveRest = invList
        .filter((i) => LIVE_INVOICE_STATUSES.includes(i.status))
        .reduce(
          (s, i) => s + Math.max(0, (parseFloat(i.total_due) || 0) - (parseFloat(i.paid_amount) || 0)),
          0
        );

      let events = [];
      const ids = invList.map((i) => i.id);
      if (ids.length > 0) {
        const { data: eventsData, error: eventsError } = await supabase
          .from('atmos_payment_events')
          .select('id, provider, external_tx_id, invoice_id, amount, status, created_at')
          .in('invoice_id', ids)
          .order('created_at', { ascending: false });
        if (eventsError) console.warn('Не удалось загрузить события списаний:', eventsError);
        events = Array.isArray(eventsData) ? eventsData : [];
      }
      const grouped = {};
      for (const ev of events) {
        if (!grouped[ev.invoice_id]) grouped[ev.invoice_id] = [];
        grouped[ev.invoice_id].push(ev);
      }

      if (!mountedRef.current) return;
      setSummary({
        turnover: Math.round(turnover * 100) / 100,
        commission: Math.round(commission * 100) / 100,
        completedCount: completed.length,
        paidTotal: Math.round(paidTotal * 100) / 100,
        liveRest: Math.round(liveRest * 100) / 100
      });
      setInvoices(invList);
      setEventsByInvoice(grouped);
      setState('ready');
    } catch (err) {
      if (!mountedRef.current) return;
      console.error('Ошибка загрузки кабинета финансов:', err);
      setState('error');
    }
  }, [user, activeShopId]);

  useEffect(() => {
    mountedRef.current = true;
    if (!loading && user) load();
    if (!loading && !user) navigate('/login');
    return () => {
      mountedRef.current = false;
    };
  }, [loading, user, load, navigate]);

  const handlePayInvoice = async (inv) => {
    if (processingInvoiceId) return;
    const rest =
      Math.max(0, Math.round(((parseFloat(inv.total_due) || 0) - (parseFloat(inv.paid_amount) || 0)) * 100) / 100);
    if (rest <= 0) return;
    setProcessingInvoiceId(inv.id);
    setStatusMessage(null);
    try {
      const updated = await withTimeout(
        callRpcDirect('pay_commission_invoice', { p_invoice_id: inv.id, p_amount: rest }),
        SETTLEMENT_TIMEOUT_MS
      );
      const record = Array.isArray(updated) ? updated[0] : updated;
      setStatusMessage({
        type: 'success',
        text: t('sellerFinancePage.paySuccess', 'Оплата проведена на {{sum}} UZS (статус: {{status}})', {
          sum: fmtMoney(rest),
          status: record?.status || 'paid'
        })
      });
      await load();
    } catch (err) {
      console.error('Ошибка оплаты счёта:', err);
      setStatusMessage({ type: 'error', text: err?.message || t('sellerFinancePage.payError', 'Не удалось оплатить счёт') });
    } finally {
      setProcessingInvoiceId(null);
    }
  };

  const openBindModal = () => {
    setBindStep('card');
    setCardNumber('');
    setCardExpiry('');
    setOtpCode('');
    setBindSession(null);
    setBindMessage(null);
    setShowBindModal(true);
  };

  const handleBindInit = async (e) => {
    e.preventDefault();
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length !== 16 || !cardExpiry.trim()) {
      setBindMessage({ type: 'error', text: t('sellerFinancePage.bindErrDigits', 'Введите 16 цифр карты и срок действия (MM/YY)') });
      return;
    }
    setBindProcessing(true);
    setBindMessage(null);
    try {
      const token = readStoredAccessToken();
      const res = await fetch('/api/atmos/bind-card/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          shop_id: activeShopId,
          card_number: digits,
          expiry: cardExpiry.trim()
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.status === 0 || json?.ok === false) {
        throw new Error(json?.message || json?.error || `HTTP ${res.status}`);
      }
      setBindSession(json?.transaction_id || json?.session_id || null);
      setBindStep('otp');
      setBindMessage({ type: 'success', text: json?.message || t('sellerFinancePage.bindSmsSent', 'SMS-код отправлен на телефон банка') });
    } catch (err) {
      setBindMessage({ type: 'error', text: err?.message || t('sellerFinancePage.bindInitError', 'Ошибка инициализации привязки') });
    } finally {
      setBindProcessing(false);
    }
  };

  const handleBindConfirm = async (e) => {
    e.preventDefault();
    if (!otpCode.trim()) {
      setBindMessage({ type: 'error', text: t('sellerFinancePage.bindErrOtp', 'Введите код из SMS') });
      return;
    }
    if (!bindSession) {
      setBindMessage({ type: 'error', text: t('sellerFinancePage.bindErrSession', 'Сначала получите SMS: транзакция привязки не создана') });
      return;
    }
    setBindProcessing(true);
    setBindMessage(null);
    try {
      const token = readStoredAccessToken();
      const res = await fetch('/api/atmos/bind-card/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          shop_id: activeShopId,
          transaction_id: bindSession,
          otp: otpCode.trim(),
          expiry: cardExpiry.trim()
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.status === 0 || json?.ok === false) {
        throw new Error(json?.message || json?.error || `HTTP ${res.status}`);
      }
      setShowBindModal(false);
      setStatusMessage({
        type: 'success',
        text: t('sellerFinancePage.bindSuccess', 'Карта привязана: маска {{mask}}; токен хранится только на сервере', {
          mask: json?.card_mask || '—'
        })
      });
      await load();
    } catch (err) {
      setBindMessage({ type: 'error', text: err?.message || t('sellerFinancePage.bindConfirmError', 'Ошибка подтверждения привязки') });
    } finally {
      setBindProcessing(false);
    }
  };

  if (loading || state === 'loading') {
    return <div style={{ padding: '40px', textAlign: 'center', color: '#666' }}>{t('sellerFinancePage.loading', 'Загрузка финансов…')}</div>;
  }

  if (state === 'error') {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <div style={{ color: '#b71c1c', marginBottom: '12px' }}>{t('sellerFinancePage.loadError', 'Не удалось загрузить данные кабинета')}</div>
        <button
          type="button"
          onClick={load}
          style={{ padding: '10px 18px', borderRadius: '8px', border: '1px solid #ccc', backgroundColor: '#f8f9fa', cursor: 'pointer', fontWeight: 600 }}
        >
          {t('sellerFinancePage.retry', '🔄 Повторить')}
        </button>
      </div>
    );
  }

  if (shops.length === 0) {
    return (
      <div style={{ padding: '40px', maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
        <div style={{ fontSize: '3rem', marginBottom: '10px' }}>🏪</div>
        <p style={{ color: '#666', marginBottom: '15px' }}>{t('sellerFinancePage.noShopText', 'У вас пока нет магазина — финансовый кабинет появится после его создания.')}</p>
        <button
          type="button"
          onClick={() => navigate('/create-shop')}
          style={{ backgroundColor: '#e91e63', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}
        >
          {t('sellerFinancePage.createShop', '+ Создать магазин')}
        </button>
      </div>
    );
  }

  const badgeStyle = (type) => ({
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '999px',
    fontSize: '0.78rem',
    fontWeight: 700,
    whiteSpace: 'nowrap',
    backgroundColor: type === 'paid' ? '#e8f5e9' : type === 'unpaid' ? '#fff3e0' : type === 'error' ? '#fdecea' : '#f1f3f5',
    color: type === 'paid' ? '#2e7d32' : type === 'unpaid' ? '#e65100' : type === 'error' ? '#b71c1c' : '#666'
  });

  return (
    <div style={{ padding: '20px', maxWidth: '900px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '18px' }}>
        <h1 style={{ margin: 0, fontSize: '1.6rem', color: '#333' }}>{t('sellerFinancePage.title', '💳 Финансы и комиссия')}</h1>
        <button
          type="button"
          onClick={load}
          style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #ccc', backgroundColor: '#f8f9fa', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
        >
          {t('sellerFinancePage.refresh', '🔄 Обновить')}
        </button>
      </div>

      {/* Выбор магазина (до 2 у продавца) */}
      {shops.length > 1 && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          {shops.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveShopId(s.id)}
              style={{
                padding: '8px 14px',
                borderRadius: '999px',
                border: s.id === activeShopId ? '2px solid #e91e63' : '1px solid #ccc',
                backgroundColor: s.id === activeShopId ? '#fff0f5' : '#fff',
                color: '#333',
                fontWeight: 600,
                fontSize: '0.88rem',
                cursor: 'pointer'
              }}
            >
              🏪 {s.name}
            </button>
          ))}
        </div>
      )}

      {/* Баннер скрытой витрины */}
      {activeShop && activeShop.is_visible === false && (
        <div style={{
          padding: '14px 18px',
          borderRadius: '10px',
          marginBottom: '16px',
          backgroundColor: '#fdecea',
          border: '1px solid #f5c6cb',
          color: '#b71c1c',
          fontSize: '0.92rem'
        }}>
          ⚠️ <strong>{t('sellerFinancePage.hiddenShowcaseTitle', 'Витрина скрыта:')}</strong>
          {t('sellerFinancePage.hiddenShowcaseText', ' есть просроченный долг по комиссии. Оплатите счёт — и товары снова станут видны покупателям.')}
        </div>
      )}

      {statusMessage && (
        <div style={{
          padding: '12px 16px',
          borderRadius: '10px',
          marginBottom: '16px',
          backgroundColor: statusMessage.type === 'success' ? '#e8f5e9' : '#fdecea',
          color: statusMessage.type === 'success' ? '#1b5e20' : '#b71c1c',
          border: `1px solid ${statusMessage.type === 'success' ? '#a5d6a7' : '#f5c6cb'}`,
          fontSize: '0.9rem'
        }}>
          {statusMessage.text}
        </div>
      )}

      {/* Виджет карты */}
      <div style={{
        padding: '18px 20px',
        backgroundColor: '#fff',
        borderRadius: '12px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
        border: '1px solid #e9ecef',
        marginBottom: '16px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '12px',
        flexWrap: 'wrap'
      }}>
        <div>
          <div style={{ fontSize: '0.85rem', color: '#666', marginBottom: '4px' }}>{t('sellerFinancePage.cardWidgetLabel', 'Карта для списаний ATMOS')}</div>
          {activeShop?.atmos_card_mask ? (
            <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#212529', fontFamily: 'monospace' }}>
              💳 {activeShop.atmos_card_mask}
            </div>
          ) : (
            <div style={{ fontSize: '0.95rem', color: '#856404' }}>
              {t('sellerFinancePage.cardNotBound', 'Карта не привязана — автосписания комиссии будут недоступны')}
            </div>
          )}
          <div style={{ fontSize: '0.75rem', color: '#999', marginTop: '4px' }}>
            {t('sellerFinancePage.cardTokenNote', 'Токен хранится только на сервере; здесь видна лишь маска')}
          </div>
        </div>
        <button
          type="button"
          onClick={openBindModal}
          style={{
            padding: '10px 16px',
            borderRadius: '8px',
            border: 'none',
            backgroundColor: activeShop?.atmos_card_mask ? '#6c757d' : '#e91e63',
            color: '#fff',
            fontWeight: 600,
            cursor: 'pointer',
            whiteSpace: 'nowrap'
          }}
        >
          {activeShop?.atmos_card_mask ? t('sellerFinancePage.changeCard', 'Сменить карту') : t('sellerFinancePage.bindCard', 'Привязать карту')}
        </button>
      </div>

      {/* Сводка взаиморасчётов */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '20px' }}>
        <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #4caf50' }}>
          <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>
            {t('sellerFinancePage.sumTurnover', 'Оборот (completed, {{count}})', { count: summary.completedCount })}
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#2e7d32' }}>{fmtMoney(summary.turnover)} UZS</div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #ff9800' }}>
          <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>{t('sellerFinancePage.sumCommission', 'Комиссия 5%')}</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#e65100' }}>{fmtMoney(summary.commission)} UZS</div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #2196f3' }}>
          <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>{t('sellerFinancePage.sumPaid', 'Оплачено платформе')}</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#1976d2' }}>{fmtMoney(summary.paidTotal)} UZS</div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #e91e63' }}>
          <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>{t('sellerFinancePage.sumDebt', 'Долг магазина')}</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, color: (parseFloat(activeShop?.commission_debt) || 0) > 0 ? '#d63384' : '#495057' }}>
            {fmtMoney(activeShop?.commission_debt)} UZS
          </div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #6c757d' }}>
          <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>{t('sellerFinancePage.sumLiveRest', 'Остаток по живым счетам')}</div>
          <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#495057' }}>{fmtMoney(summary.liveRest)} UZS</div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '14px 16px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '4px solid #9c27b0' }}>
          <div style={{ color: '#666', fontSize: '0.8rem', marginBottom: '4px' }}>{t('sellerFinancePage.sumNext', 'Следующее списание')}</div>
          <div style={{ fontSize: '1rem', fontWeight: 700, color: '#495057' }}>{t('sellerFinancePage.sumNextValue', 'ежедневно, 00:00 (Ташкент)')}</div>
        </div>
      </div>

      {/* История инвойсов */}
      <h2 style={{ fontSize: '1.15rem', color: '#333', marginBottom: '12px' }}>{t('sellerFinancePage.invoicesTitle', 'Счета и списания')}</h2>
      {invoices.length === 0 ? (
        <div style={{ padding: '24px', backgroundColor: '#fff', borderRadius: '12px', border: '1px solid #e0e0e0', textAlign: 'center', color: '#777' }}>
          {t('sellerFinancePage.invoicesEmpty', 'Счетов пока нет: они создаются автоматически по завершённым заказам')}
        </div>
      ) : (
        invoices.map((inv) => {
          const rest = Math.max(0, Math.round(((parseFloat(inv.total_due) || 0) - (parseFloat(inv.paid_amount) || 0)) * 100) / 100);
          const badge = INVOICE_BADGE[inv.status] || { type: 'none', key: 'badgeCancelled', def: inv.status };
          const isLive = LIVE_INVOICE_STATUSES.includes(inv.status);
          const events = eventsByInvoice[inv.id] || [];
          const isBusy = processingInvoiceId === inv.id;
          return (
            <div key={inv.id} style={{ backgroundColor: '#fff', borderRadius: '12px', border: '1px solid #e0e0e0', boxShadow: '0 2px 8px rgba(0,0,0,0.05)', padding: '16px 18px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <strong style={{ fontFamily: 'monospace' }}>#{String(inv.id).substring(0, 8)}</strong>
                  <span style={badgeStyle(badge.type)}>{t(`sellerFinancePage.${badge.key}`, badge.def)}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: '#888' }}>
                  {t('sellerFinancePage.invCreated', 'создан:')} {fmtDateTime(inv.created_at)}
                  {inv.paid_at ? ` · ${t('sellerFinancePage.invPaidAt', 'оплачен:')} ${fmtDateTime(inv.paid_at)}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap', fontSize: '0.92rem', color: '#444', marginBottom: '12px' }}>
                <span>{t('sellerFinancePage.invTotal', 'Счёт:')} <strong>{fmtMoney(inv.total_due)} UZS</strong></span>
                <span>{t('sellerFinancePage.invPaid', 'Оплачено:')} <strong style={{ color: '#2e7d32' }}>{fmtMoney(inv.paid_amount)} UZS</strong></span>
                <span>{t('sellerFinancePage.invRest', 'Остаток:')} <strong style={{ color: rest > 0 ? '#d63384' : '#495057' }}>{fmtMoney(rest)} UZS</strong></span>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === inv.id ? null : inv.id)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #ccc', backgroundColor: '#f8f9fa', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}
                >
                  {expandedId === inv.id
                    ? t('sellerFinancePage.hideEvents', 'Скрыть списания')
                    : t('sellerFinancePage.moreEvents', 'Подробнее ({{count}})', { count: events.length })}
                </button>
                {(isLive || inv.status === 'failed') && rest > 0 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handlePayInvoice(inv)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: inv.status === 'failed' || inv.status === 'overdue' ? '#e65100' : '#2e7d32',
                      color: '#fff',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: isBusy ? 'not-allowed' : 'pointer',
                      opacity: isBusy ? 0.7 : 1,
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {isBusy
                      ? t('sellerFinancePage.processing', 'Обработка...')
                      : inv.status === 'failed'
                        ? t('sellerFinancePage.retryPayBtn', 'Повторить оплату {{sum}} UZS', { sum: fmtMoney(rest) })
                        : t('sellerFinancePage.payBtn', 'Оплатить {{sum}} UZS', { sum: fmtMoney(rest) })}
                  </button>
                )}
              </div>
              {expandedId === inv.id && (
                <div style={{ marginTop: '12px', borderTop: '1px solid #f0f0f0', paddingTop: '10px' }}>
                  {events.length === 0 ? (
                    <div style={{ fontSize: '0.85rem', color: '#999' }}>{t('sellerFinancePage.noEvents', 'Списаний ATMOS по этому счёту ещё не было')}</div>
                  ) : (
                    events.map((ev) => (
                      <div key={ev.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', fontSize: '0.85rem', color: '#555', padding: '6px 0', borderBottom: '1px dashed #eee' }}>
                        <span>{fmtDateTime(ev.created_at)} · {ev.provider}</span>
                        <span style={{ fontFamily: 'monospace' }}>tx: {String(ev.external_tx_id).substring(0, 18)}…</span>
                        <strong style={{ color: '#2e7d32' }}>−{fmtMoney(ev.amount)} UZS</strong>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })
      )}

      {/* Модалка привязки карты */}
      {showBindModal && (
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
          <div style={{ backgroundColor: '#fff', borderRadius: '16px', padding: '24px', maxWidth: '420px', width: '100%', boxShadow: '0 10px 25px rgba(0,0,0,0.2)' }}>
            <h3 style={{ marginTop: 0, marginBottom: '15px', color: '#333' }}>
              {bindStep === 'card' ? t('sellerFinancePage.bindModalTitleCard', 'Привязка карты') : t('sellerFinancePage.bindModalTitleOtp', 'Подтверждение по SMS')}
            </h3>
            {bindMessage && (
              <div style={{
                padding: '10px 12px',
                borderRadius: '8px',
                marginBottom: '12px',
                fontSize: '0.85rem',
                backgroundColor: bindMessage.type === 'success' ? '#e8f5e9' : '#fdecea',
                color: bindMessage.type === 'success' ? '#1b5e20' : '#b71c1c'
              }}>
                {bindMessage.text}
              </div>
            )}
            {bindStep === 'card' ? (
              <form onSubmit={handleBindInit}>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500, color: '#333' }}>{t('sellerFinancePage.cardNumberLabel', 'Номер карты')}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  placeholder="0000 0000 0000 0000"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ccc', fontSize: '1rem', boxSizing: 'border-box', marginBottom: '12px' }}
                  required
                />
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500, color: '#333' }}>{t('sellerFinancePage.expiryLabel', 'Срок действия (MM/YY)')}</label>
                <input
                  type="text"
                  value={cardExpiry}
                  onChange={(e) => setCardExpiry(e.target.value)}
                  placeholder="12/28"
                  maxLength={5}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ccc', fontSize: '1rem', boxSizing: 'border-box', marginBottom: '8px' }}
                  required
                />
                <div style={{ fontSize: '0.75rem', color: '#999', margin: '8px 0 16px' }}>
                  {t('sellerFinancePage.bindNote', 'Карта привязывается к магазину «{{shop}}»; токен хранится только на сервере ATMOS/платформы', { shop: activeShop?.name })}
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="button" onClick={() => setShowBindModal(false)} disabled={bindProcessing}
                    style={{ flex: 1, padding: '12px', borderRadius: '8px', border: '1px solid #ccc', backgroundColor: '#f1f3f5', color: '#333', fontWeight: 600, cursor: 'pointer' }}>
                    {t('sellerFinancePage.cancel', 'Отмена')}
                  </button>
                  <button type="submit" disabled={bindProcessing}
                    style={{ flex: 1, padding: '12px', borderRadius: '8px', border: 'none', backgroundColor: '#e91e63', color: '#fff', fontWeight: 'bold', cursor: 'pointer' }}>
                    {bindProcessing ? t('sellerFinancePage.sending', 'Отправка...') : t('sellerFinancePage.getSms', 'Получить SMS')}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleBindConfirm}>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 500, color: '#333' }}>{t('sellerFinancePage.otpLabel', 'Код из SMS')}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ccc', fontSize: '1rem', boxSizing: 'border-box' }}
                  required
                />
                <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                  <button type="button" onClick={() => setBindStep('card')} disabled={bindProcessing}
                    style={{ flex: 1, padding: '12px', borderRadius: '8px', border: '1px solid #ccc', backgroundColor: '#f1f3f5', color: '#333', fontWeight: 600, cursor: 'pointer' }}>
                    {t('sellerFinancePage.back', 'Назад')}
                  </button>
                  <button type="submit" disabled={bindProcessing}
                    style={{ flex: 1, padding: '12px', borderRadius: '8px', border: 'none', backgroundColor: '#2e7d32', color: '#fff', fontWeight: 'bold', cursor: 'pointer' }}>
                    {bindProcessing ? t('sellerFinancePage.checking', 'Проверка...') : t('sellerFinancePage.bindBtn', 'Привязать')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}