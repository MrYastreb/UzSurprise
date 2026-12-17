// src/components/LastCompletedOrderStat.jsx
// Карточка главного экрана админа: дата/время завершения последнего заказа (по Ташкенту).
// Живое обновление через realtime по таблице orders.
import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../utils/supabaseClient';

const TZ = 'Asia/Tashkent';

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

export default function LastCompletedOrderStat() {
  const [row, setRow] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | empty | error
  const mountedRef = useRef(true);
  const debounceRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('id, completed_at, created_at, total_amount, shop_id, shops(name)')
        .eq('status', 'completed')
        .order('completed_at', { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      if (!mountedRef.current) return;
      if (error) throw error;
      if (!data) {
        setRow(null);
        setState('empty');
        return;
      }
      setRow(data);
      setState('ready');
    } catch (err) {
      if (!mountedRef.current) return;
      console.error('Ошибка загрузки последнего завершённого заказа:', err);
      setState('error');
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    load();
    const channel = supabase
      .channel('last-completed-order-stat')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
          if (mountedRef.current) load();
        }, 400);
      })
      .subscribe();
    return () => {
      mountedRef.current = false;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(channel);
    };
  }, [load]);

  const cardStyle = {
    backgroundColor: '#fff',
    padding: '18px',
    borderRadius: '12px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
    borderLeft: '5px solid #4caf50',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    minWidth: 0
  };

  if (state === 'loading') {
    return (
      <div style={cardStyle}>
        <div style={{ color: '#666', fontSize: '0.85rem' }}>🕒 Последний завершённый заказ</div>
        <div style={{ fontSize: '1.3rem', fontWeight: 'bold', color: '#bbb' }}>Загрузка…</div>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div style={{ ...cardStyle, borderLeftColor: '#b71c1c' }}>
        <div style={{ color: '#666', fontSize: '0.85rem' }}>🕒 Последний завершённый заказ</div>
        <div style={{ fontSize: '0.95rem', color: '#b71c1c' }}>Не удалось загрузить</div>
        <button
          type="button"
          onClick={load}
          style={{ alignSelf: 'flex-start', padding: '6px 12px', borderRadius: '8px', border: '1px solid #ccc', backgroundColor: '#f8f9fa', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}
        >
          🔄 Повторить
        </button>
      </div>
    );
  }

  if (state === 'empty' || !row) {
    return (
      <div style={cardStyle}>
        <div style={{ color: '#666', fontSize: '0.85rem' }}>🕒 Последний завершённый заказ</div>
        <div style={{ fontSize: '1.3rem', fontWeight: 'bold', color: '#999' }}>Пока нет</div>
        <div style={{ fontSize: '0.8rem', color: '#999' }}>Завершённых заказов ещё не было</div>
      </div>
    );
  }

  const when = row.completed_at || row.created_at;
  const shopName = row.shops?.name || 'Магазин';
  const amount = parseFloat(row.total_amount) || 0;

  return (
    <div style={cardStyle}>
      <div style={{ color: '#666', fontSize: '0.85rem' }}>🕒 Последний завершённый заказ · Ташкент</div>
      <div style={{ fontSize: '1.3rem', fontWeight: 'bold', color: '#2e7d32', whiteSpace: 'nowrap' }}>
        {fmtDateTime(when)}
      </div>
      <div style={{ fontSize: '0.8rem', color: '#888', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        #{String(row.id).substring(0, 8)} · {shopName} · {amount.toLocaleString('ru-RU')} UZS
      </div>
    </div>
  );
}