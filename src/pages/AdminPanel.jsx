// src/pages/AdminPanel.jsx
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../utils/supabaseClient';
import LastCompletedOrderStat from '../components/LastCompletedOrderStat';

const ACTIVE_STATUSES = ['pending', 'confirmed', 'in_delivery'];

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function AdminPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading: authLoading, isAdminOrOwner } = useAuth();
  const [stats, setStats] = useState({
    usersCount: 0,
    shopsCount: 0,
    ordersCount: 0,
    activeOrdersCount: 0,
    totalRevenue: 0
  });
  const [orders, setOrders] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'users'

  useEffect(() => {
    if (user && isAdminOrOwner) {
      fetchAdminData();
    }
  }, [user, isAdminOrOwner]);

  const fetchAdminData = async () => {
    try {
      setLoading(true);
      // 1. Статистика: Пользователи
      const { data: usersData, count: usersCount } = await supabase
        .from('users')
        .select('*', { count: 'exact' });
      // 2. Статистика: Магазины
      const { count: shopsCount } = await supabase
        .from('shops')
        .select('*', { count: 'exact', head: true });
      // 3. Все заказы платформы (+ дата завершения)
      const { data: ordersData, count: ordersCount, error: ordersError } = await supabase
        .from('orders')
        .select(`
          id, total_amount, status, created_at, completed_at,
          receiver_name, receiver_phone, delivery_city, delivery_address,
          buyer_id, shop_id,
          shops(name)
        `)
        .order('created_at', { ascending: false });
      if (ordersError) throw ordersError;

      const activeOrdersCount =
        ordersData?.filter((o) => ACTIVE_STATUSES.includes(o.status)).length || 0;
      // Оборот считаем только по завершённым сделкам
      const totalRevenue =
        ordersData
          ?.filter((o) => o.status === 'completed')
          .reduce((sum, o) => sum + (parseFloat(o.total_amount) || 0), 0) || 0;

      setStats({
        usersCount: usersCount || 0,
        shopsCount: shopsCount || 0,
        ordersCount: ordersCount || 0,
        activeOrdersCount,
        totalRevenue
      });
      setOrders(ordersData || []);
      setUsersList(usersData || []);
    } catch (err) {
      console.error('Ошибка загрузки данных админ-панели:', err);
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>{t('common.loading')}</div>;
  }
  if (!user) {
    navigate('/login');
    return null;
  }
  if (!isAdminOrOwner) {
    navigate('/');
    return null;
  }

  const roleText = isAdminOrOwner ? t('adminPanel.roleOwnerAdmin') : t('adminPanel.roleUser');

  const getStatusBadge = (status) => {
    const statusMap = {
      pending: { text: 'Ожидает', bg: '#fff3cd', color: '#856404' },
      confirmed: { text: 'Принят', bg: '#cce5ff', color: '#004085' },
      in_delivery: { text: 'В доставке', bg: '#e8daff', color: '#5a2d82' },
      completed: { text: 'Завершён', bg: '#d4edda', color: '#155724' },
      cancelled: { text: 'Отменён', bg: '#f8d7da', color: '#721c24' },
      // легаси-значения на случай старых строк
      created: { text: 'Ожидает', bg: '#fff3cd', color: '#856404' },
      paid: { text: 'Принят', bg: '#cce5ff', color: '#004085' },
      shipped: { text: 'В доставке', bg: '#e8daff', color: '#5a2d82' },
      delivered: { text: 'Завершён', bg: '#d4edda', color: '#155724' }
    };
    const config = statusMap[status] || { text: status, bg: '#e2e3e5', color: '#383d41' };
    return (
      <span style={{
        padding: '4px 10px',
        borderRadius: '6px',
        fontSize: '0.8rem',
        fontWeight: 'bold',
        backgroundColor: config.bg,
        color: config.color,
        whiteSpace: 'nowrap'
      }}>
        {config.text}
      </span>
    );
  };

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto', boxSizing: 'border-box' }}>
      <div style={{ marginBottom: '25px' }}>
        <h1 style={{ fontSize: '2rem', margin: '0 0 10px 0', color: '#333' }}>
          👑 {t('adminPanel.title')}
        </h1>
        <p style={{ color: '#666', margin: '0 0 5px 0' }}>
          {t('adminPanel.welcome', { role: roleText })}
        </p>
        <p style={{ color: '#888', fontSize: '0.9rem', margin: 0 }}>
          {t('adminPanel.description')}
        </p>
      </div>

      {/* Карточки аналитики и статистики */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '15px',
        marginBottom: '30px'
      }}>
        <div style={{ backgroundColor: '#fff', padding: '18px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '5px solid #e91e63' }}>
          <div style={{ color: '#666', fontSize: '0.85rem', marginBottom: '5px' }}>👥 Пользователи</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 'bold', color: '#333' }}>{stats.usersCount}</div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '18px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '5px solid #2196f3' }}>
          <div style={{ color: '#666', fontSize: '0.85rem', marginBottom: '5px' }}>🏪 Магазины</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 'bold', color: '#333' }}>{stats.shopsCount}</div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '18px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '5px solid #ff9800' }}>
          <div style={{ color: '#666', fontSize: '0.85rem', marginBottom: '5px' }}>📦 Активные заказы</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 'bold', color: '#333' }}>{stats.activeOrdersCount} / {stats.ordersCount}</div>
        </div>
        <div style={{ backgroundColor: '#fff', padding: '18px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: '5px solid #4caf50' }}>
          <div style={{ color: '#666', fontSize: '0.85rem', marginBottom: '5px' }}>💰 Оборот платформы</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 'bold', color: '#333' }}>{stats.totalRevenue.toLocaleString('ru-RU')} UZS</div>
        </div>
        {/* Дата завершения последнего заказа (живое обновление) */}
        <LastCompletedOrderStat />
      </div>

      {/* Кнопка перехода к балансу */}
      <div style={{ marginBottom: '30px' }}>
        <button
          onClick={() => navigate('/platform-balance')}
          style={{
            backgroundColor: '#e91e63',
            color: 'white',
            border: 'none',
            padding: '12px 24px',
            borderRadius: '8px',
            cursor: 'pointer',
            fontWeight: '600',
            fontSize: '1rem',
            boxShadow: '0 2px 6px rgba(233, 30, 99, 0.3)'
          }}
        >
          💳 {t('adminPanel.toBalanceBtn')}
        </button>
      </div>

      {/* Навигационные вкладки */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', borderBottom: '2px solid #eee', paddingBottom: '10px' }}>
        <button
          onClick={() => setActiveTab('orders')}
          style={{
            padding: '10px 20px',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 'bold',
            fontSize: '0.95rem',
            backgroundColor: activeTab === 'orders' ? '#e91e63' : '#f0f0f0',
            color: activeTab === 'orders' ? 'white' : '#555'
          }}
        >
          📦 Все заказы ({orders.length})
        </button>
        <button
          onClick={() => setActiveTab('users')}
          style={{
            padding: '10px 20px',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 'bold',
            fontSize: '0.95rem',
            backgroundColor: activeTab === 'users' ? '#e91e63' : '#f0f0f0',
            color: activeTab === 'users' ? 'white' : '#555'
          }}
        >
          👥 Пользователи ({usersList.length})
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px' }}>Загрузка данных платформы...</div>
      ) : activeTab === 'orders' ? (
        /* Таблица заказов */
        <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8f9fa', borderBottom: '2px solid #eee' }}>
                  <th style={{ padding: '12px' }}>ID заказа</th>
                  <th style={{ padding: '12px' }}>Магазин</th>
                  <th style={{ padding: '12px' }}>Получатель</th>
                  <th style={{ padding: '12px' }}>Город / Адрес</th>
                  <th style={{ padding: '12px' }}>Сумма</th>
                  <th style={{ padding: '12px' }}>Статус</th>
                  <th style={{ padding: '12px' }}>Завершён</th>
                  <th style={{ padding: '12px' }}>Чат</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '24px', textAlign: 'center', color: '#777' }}>
                      Заказов пока нет
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => (
                    <tr key={order.id} style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '12px', fontFamily: 'monospace', fontWeight: 'bold' }}>
                        #{order.id.substring(0, 8)}
                      </td>
                      <td style={{ padding: '12px' }}>{order.shops?.name || '—'}</td>
                      <td style={{ padding: '12px' }}>
                        <div><strong>{order.receiver_name || '—'}</strong></div>
                        <div style={{ color: '#777', fontSize: '0.8rem' }}>{order.receiver_phone}</div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div>{order.delivery_city}</div>
                        <div style={{ color: '#777', fontSize: '0.8rem' }}>{order.delivery_address}</div>
                      </td>
                      <td style={{ padding: '12px', fontWeight: 'bold', color: '#333', whiteSpace: 'nowrap' }}>
                        {(parseFloat(order.total_amount) || 0).toLocaleString('ru-RU')} UZS
                      </td>
                      <td style={{ padding: '12px' }}>{getStatusBadge(order.status)}</td>
                      <td style={{ padding: '12px', color: '#555', whiteSpace: 'nowrap' }}>
                        {order.status === 'completed' ? fmtDateTime(order.completed_at || order.created_at) : '—'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <button
                          onClick={() => navigate(`/chat/${order.id}`)}
                          style={{
                            padding: '6px 12px',
                            backgroundColor: '#2196f3',
                            color: 'white',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          💬 Чат
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Таблица пользователей */
        <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8f9fa', borderBottom: '2px solid #eee' }}>
                  <th style={{ padding: '12px' }}>Имя / Email</th>
                  <th style={{ padding: '12px' }}>Роль</th>
                  <th style={{ padding: '12px' }}>Дата регистрации</th>
                  <th style={{ padding: '12px' }}>Действия</th>
                </tr>
              </thead>
              <tbody>
                {usersList.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: '#777' }}>
                      Пользователей пока нет
                    </td>
                  </tr>
                ) : (
                  usersList.map((u) => (
                    <tr key={u.id} style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '12px' }}>
                        <div style={{ fontWeight: 'bold' }}>
                          {`${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email || 'Пользователь'}
                        </div>
                        <div style={{ color: '#888', fontSize: '0.8rem' }}>{u.email}</div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          padding: '4px 8px',
                          borderRadius: '4px',
                          fontSize: '0.8rem',
                          backgroundColor: u.role === 'admin' || u.role === 'owner' ? '#ffe5ec' : '#e9ecef',
                          color: u.role === 'admin' || u.role === 'owner' ? '#e91e63' : '#495057'
                        }}>
                          {u.role || 'user'}
                        </span>
                      </td>
                      <td style={{ padding: '12px', color: '#666' }}>
                        {u.created_at ? new Date(u.created_at).toLocaleDateString('ru-RU') : '—'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <button
                          onClick={() => navigate(`/chat/${u.id}`)}
                          style={{
                            padding: '6px 12px',
                            backgroundColor: '#2196f3',
                            color: 'white',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          💬 Открыть чат
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}