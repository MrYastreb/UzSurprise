// src/components/SellerSalesStats.jsx
// Аналитика продаж продавца: сегодня / вчера / 7 дней / текущий месяц (с 1-го числа) / конкретный день.
// Показывает оборот, комиссию 5% и «чистыми» за выбранный период + график 7 дней.
// Только чтение завершённых заказов по RLS; деньги не меняются.
import { useEffect, useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';

const TZ = 'Asia/Tashkent';
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const CHART_DAYS = 7;
const PICKER_DAYS = 35;

function boundsForOffset(offsetDays) {
  const n = new Date(Date.now() + TASHKENT_OFFSET_MS);
  const start = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + offsetDays, 0, 0, 0, 0) - TASHKENT_OFFSET_MS;
  const end = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + offsetDays, 23, 59, 59, 999) - TASHKENT_OFFSET_MS;
  return { start, end };
}
function getMonthBounds() {
  const n = new Date(Date.now() + TASHKENT_OFFSET_MS);
  const start = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1, 0, 0, 0, 0) - TASHKENT_OFFSET_MS;
  return { start, end: boundsForOffset(0).end };
}
function isoOfMs(ms) { return new Date(ms + TASHKENT_OFFSET_MS).toISOString().slice(0, 10); }
function todayIso() { return isoOfMs(Date.now()); }
function dmy(iso) { return iso.slice(8, 10) + '.' + iso.slice(5, 7); }
function boundsForIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return {
    start: Date.UTC(y, m - 1, d, 0, 0, 0, 0) - TASHKENT_OFFSET_MS,
    end: Date.UTC(y, m - 1, d, 23, 59, 59, 999) - TASHKENT_OFFSET_MS
  };
}
function fmtMoney(v) { return (Number(v) || 0).toLocaleString('ru-RU'); }
function fmtShort(v) {
  const n = Number(v) || 0;
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(n % 1000 ? 1 : 0) + 'k';
  return String(Math.round(n));
}
function feeOf(o) {
  const c = parseFloat(o.commission_amount);
  if (!Number.isNaN(c) && c > 0) return c;
  const p = parseFloat(o.platform_fee_amount);
  if (!Number.isNaN(p) && p > 0) return p;
  const total = parseFloat(o.total_amount) || 0;
  const rate = parseFloat(o.commission_rate) || 0.05;
  return Math.round(total * rate * 100) / 100;
}
function bucketOf(orders, start, end) {
  let sales = 0, commission = 0, count = 0;
  for (const o of orders) {
    const eff = o.completed_at || o.created_at;
    const ms = eff ? new Date(eff).getTime() : NaN;
    if (Number.isNaN(ms) || ms < start || ms > end) continue;
    sales += parseFloat(o.total_amount) || 0;
    commission += feeOf(o);
    count += 1;
  }
  sales = Math.round(sales * 100) / 100;
  commission = Math.round(commission * 100) / 100;
  return { sales, commission, net: Math.round((sales - commission) * 100) / 100, count };
}

const METRIC_COLOR = {
  sales: { main: '#e91e63', light: '#f8bbd0' },
  net: { main: '#2e7d32', light: '#a5d6a7' },
  commission: { main: '#e65100', light: '#ffcc80' }
};

export default function SellerSalesStats({ shopId }) {
  const { t } = useTranslation();
  const [orders, setOrders] = useState([]);
  const [focus, setFocus] = useState('today'); // today | yesterday | week | month | custom
  const [selectedDate, setSelectedDate] = useState(todayIso());
  const [metric, setMetric] = useState('sales');
  const [hoverIdx, setHoverIdx] = useState(null);
  const [loading, setLoading] = useState(true);

  const monthBounds = useMemo(() => getMonthBounds(), []);
  const windowStartMs = useMemo(
    () => Math.min(monthBounds.start, boundsForOffset(-(PICKER_DAYS - 1)).start),
    [monthBounds]
  );

  const load = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    try {
      const lookbackIso = new Date(windowStartMs - 2 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from('orders')
        .select('id, total_amount, status, created_at, completed_at, commission_amount, platform_fee_amount, commission_rate')
        .eq('shop_id', shopId)
        .eq('status', 'completed')
        .gte('created_at', lookbackIso);
      if (error) throw error;
      setOrders(Array.isArray(data) ? data : []);
    } catch (e) {
      console.warn('Не удалось загрузить аналитику продаж:', e);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [shopId, windowStartMs]);

  useEffect(() => { load(); }, [load]);

  const weekBuckets = useMemo(() => {
    const arr = [];
    for (let i = CHART_DAYS - 1; i >= 0; i--) {
      const b = boundsForOffset(-i);
      const iso = isoOfMs(b.start);
      arr.push({ iso, label: dmy(iso), ...bucketOf(orders, b.start, b.end) });
    }
    return arr;
  }, [orders]);
  const todayBucket = useMemo(() => { const b = boundsForOffset(0); return bucketOf(orders, b.start, b.end); }, [orders]);
  const yesterdayBucket = useMemo(() => { const b = boundsForOffset(-1); return bucketOf(orders, b.start, b.end); }, [orders]);
  const weekBucket = useMemo(() => weekBuckets.reduce((a, x) => ({
    sales: a.sales + x.sales, commission: a.commission + x.commission, net: a.net + x.net, count: a.count + x.count
  }), { sales: 0, commission: 0, net: 0, count: 0 }), [weekBuckets]);
  const monthBucket = useMemo(() => bucketOf(orders, monthBounds.start, monthBounds.end), [orders, monthBounds]);
  const focusBucket = useMemo(() => {
    if (focus === 'today') return todayBucket;
    if (focus === 'yesterday') return yesterdayBucket;
    if (focus === 'week') return weekBucket;
    if (focus === 'month') return monthBucket;
    const b = boundsForIso(selectedDate);
    return bucketOf(orders, b.start, b.end);
  }, [focus, selectedDate, todayBucket, yesterdayBucket, weekBucket, monthBucket, orders]);

  const monthRange = dmy(isoOfMs(monthBounds.start)) + ' – ' + dmy(todayIso());
  const focusLabel =
    focus === 'today' ? t('balancePage.periodToday', 'Сегодня') + ' · ' + dmy(todayIso())
    : focus === 'yesterday' ? t('balancePage.periodYesterday', 'Вчера') + ' · ' + dmy(isoOfMs(boundsForOffset(-1).start))
    : focus === 'week' ? t('balancePage.periodWeek', '7 дней') + ' · ' + dmy(isoOfMs(boundsForOffset(-(CHART_DAYS - 1)).start)) + ' – ' + dmy(todayIso())
    : focus === 'month' ? t('balancePage.periodMonth', 'Текущий месяц') + ' · ' + monthRange
    : dmy(selectedDate);
  const chartMax = Math.max(1, ...weekBuckets.map((b) => b[metric]));
  const metricColor = METRIC_COLOR[metric];

  const periodCard = (key, label, range, bucket, active) => (
    <button
      type="button"
      onClick={() => {
        setFocus(key);
        if (key === 'today') setSelectedDate(todayIso());
        if (key === 'yesterday') setSelectedDate(isoOfMs(boundsForOffset(-1).start));
      }}
      style={{
        flex: '1 1 150px',
        textAlign: 'left',
        padding: '14px 16px',
        borderRadius: '12px',
        cursor: 'pointer',
        border: active ? '2px solid #e91e63' : '1px solid #e9ecef',
        background: active ? 'linear-gradient(135deg,#fff0f5 0%,#ffffff 70%)' : '#ffffff',
        boxShadow: active ? '0 4px 14px rgba(233,30,99,0.18)' : '0 2px 8px rgba(0,0,0,0.05)'
      }}
    >
      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: active ? '#802c3d' : '#666' }}>{label}</div>
      <div style={{ fontSize: '0.7rem', color: '#aaa', marginBottom: '6px' }}>{range}</div>
      <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#212529' }}>
        {fmtMoney(bucket.sales)} <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#888' }}>UZS</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.74rem' }}>
        <span style={{ color: '#e65100' }}>−{fmtMoney(bucket.commission)}</span>
        <span style={{ color: '#2e7d32', fontWeight: 700 }}>= {fmtMoney(bucket.net)}</span>
      </div>
    </button>
  );

  return (
    <div style={{ padding: '16px', backgroundColor: '#f8f9fa', borderRadius: '12px', border: '1px solid #e9ecef', marginBottom: '14px' }}>
      <style>{`
        .ss-scroll { scrollbar-width: thin; scrollbar-color: #e91e63 #fdeef9; }
        .ss-scroll::-webkit-scrollbar { height: 8px; }
        .ss-scroll::-webkit-scrollbar-track { background: #fdeef9; border-radius: 8px; }
        .ss-scroll::-webkit-scrollbar-thumb { background: #e91e63; border-radius: 8px; }
        .ss-scroll::-webkit-scrollbar-thumb:hover { background: #802c3d; }
      `}</style>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#495057' }}>
          {t('balancePage.salesAnalyticsTitle', 'Аналитика продаж')}
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: '#555' }}>
          {t('balancePage.pickDay', 'Выбрать день')}
          <input
            type="date"
            value={selectedDate}
            min={isoOfMs(windowStartMs)}
            max={todayIso()}
            onChange={(e) => { if (e.target.value) { setSelectedDate(e.target.value); setFocus('custom'); } }}
            style={{ padding: '6px 8px', borderRadius: '8px', border: '1px solid #ccc', fontSize: '0.85rem', color: '#333' }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {periodCard('today', t('balancePage.periodToday', 'Сегодня'), dmy(todayIso()), todayBucket, focus === 'today')}
        {periodCard('yesterday', t('balancePage.periodYesterday', 'Вчера'), dmy(isoOfMs(boundsForOffset(-1).start)), yesterdayBucket, focus === 'yesterday')}
        {periodCard('week', t('balancePage.periodWeek', '7 дней'), dmy(isoOfMs(boundsForOffset(-(CHART_DAYS - 1)).start)) + ' – ' + dmy(todayIso()), weekBucket, focus === 'week')}
        {periodCard('month', t('balancePage.periodMonth', 'Текущий месяц'), monthRange, monthBucket, focus === 'month')}
      </div>

      <div style={{ backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e9ecef', padding: '14px 16px', marginBottom: '14px' }}>
        <div style={{ fontSize: '0.8rem', color: '#888', marginBottom: '8px' }}>{focusLabel}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.92rem', color: '#333', marginBottom: '6px' }}>
          <span>{t('balancePage.breakdownSales', 'Продажи (оборот)')}</span>
          <strong>{fmtMoney(focusBucket.sales)} UZS</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.92rem', color: '#e65100', marginBottom: '6px' }}>
          <span>{t('balancePage.breakdownCommission', 'Комиссия 5%')}</span>
          <strong>−{fmtMoney(focusBucket.commission)} UZS</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '1.05rem', color: '#2e7d32', paddingTop: '8px', borderTop: '1px dashed #e0e0e0' }}>
          <span style={{ fontWeight: 700 }}>{t('balancePage.breakdownNet', 'Чистыми (после комиссии)')}</span>
          <strong style={{ fontSize: '1.3rem' }}>{fmtMoney(focusBucket.net)} UZS</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#888', marginTop: '6px' }}>
          <span>{t('balancePage.breakdownOrders', 'Заказов')}</span>
          <span>{focusBucket.count}</span>
        </div>
        {focusBucket.count === 0 && (
          <div style={{ fontSize: '0.8rem', color: '#999', marginTop: '6px' }}>
            {t('balancePage.noSales', 'Нет продаж за выбранный период')}
          </div>
        )}
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
          <div style={{ fontSize: '0.8rem', color: '#888' }}>
            {hoverIdx !== null
              ? `${weekBuckets[hoverIdx].label}: ${fmtMoney(weekBuckets[hoverIdx][metric])} UZS`
              : t('balancePage.chartTitle', 'Последние 7 дней')}
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {['sales', 'net', 'commission'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: metric === m ? `2px solid ${METRIC_COLOR[m].main}` : '1px solid #ccc',
                  backgroundColor: metric === m ? METRIC_COLOR[m].light : '#fff',
                  color: metric === m ? METRIC_COLOR[m].main : '#666'
                }}
              >
                {m === 'sales' ? t('balancePage.metricSales', 'Продажи') : m === 'net' ? t('balancePage.metricNet', 'Чистыми') : t('balancePage.metricCommission', 'Комиссия')}
              </button>
            ))}
          </div>
        </div>
        <div className="ss-scroll" style={{ overflowX: 'auto' }}>
          <svg viewBox="0 0 344 132" style={{ minWidth: '320px', width: '100%', display: 'block' }} role="img" aria-label={t('balancePage.chartTitle', 'Последние 7 дней')}>
            <defs>
              <linearGradient id="ssBar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={metricColor.main} />
                <stop offset="100%" stopColor={metricColor.light} />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3].map((g) => (
              <line key={g} x1="4" x2="340" y1={100 - g * 29} y2={100 - g * 29} stroke="#f1f3f5" strokeWidth="1" />
            ))}
            {weekBuckets.map((b, i) => {
              const h = Math.max(2, Math.round((b[metric] / chartMax) * 88));
              const x = 8 + i * 48;
              return (
                <g key={b.iso} onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)}>
                  <rect x={x} y={100 - h} width="32" height={h} rx="4" fill="url(#ssBar)" opacity={hoverIdx === null || hoverIdx === i ? 1 : 0.45} />
                  <text x={x + 16} y={96 - h} textAnchor="middle" fontSize="9" fill="#555">{fmtShort(b[metric])}</text>
                  <text x={x + 16} y={116} textAnchor="middle" fontSize="9" fill={hoverIdx === i ? '#802c3d' : '#999'} fontWeight={hoverIdx === i ? 700 : 400}>{b.label}</text>
                  <rect x={x - 4} y="0" width="40" height="124" fill="transparent" />
                </g>
              );
            })}
          </svg>
        </div>
        <div style={{ fontSize: '0.72rem', color: '#aaa', marginTop: '8px' }}>
          {loading
            ? t('balancePage.loading', 'Загрузка...')
            : t('balancePage.windowNote', 'Данные с 1-го числа текущего месяца и последние 35 дней · время по Ташкенту (UTC+5)')}
        </div>
      </div>
    </div>
  );
}