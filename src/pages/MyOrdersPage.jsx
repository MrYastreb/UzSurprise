// src/pages/MyOrdersPage.jsx
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase, supabaseRestGet } from '../utils/supabaseClient';
import { fetchUserBalance } from '../utils/balance';

export default function MyOrdersPage({ user }) {
  const { t } = useTranslation();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cancellingOrderId, setCancellingOrderId] = useState(null);
  const [balance, setBalance] = useState(0);
  const navigate = useNavigate();
  const currentUserId = user?.id || null;
  const hasLoadedOnceRef = useRef(false);

  const refreshBalance = useCallback(async () => {
    if (!currentUserId) return;
    try {
      const newBalance = await fetchUserBalance(currentUserId);
      setBalance(newBalance);
    } catch (err) {
      console.warn('Ошибка обновления баланса:', err);
    }
  }, [currentUserId]);

  const fetchOrders = useCallback(
    async ({ showSpinner = true, isCancelled = () => false } = {}) => {
      if (!currentUserId) {
        if (!isCancelled()) {
          setOrders([]);
          setError(null);
          setLoading(false);
        }
        return;
      }
      if (showSpinner) {
        setLoading(true);
      }
      setError(null);
      const watchdogTimer = setTimeout(() => {
        if (!isCancelled()) {
          setLoading(false);
          setError(t('myOrdersPage.errorText'));
        }
      }, 8000);
      try {
        const path =
          `/orders?select=id,total_amount,status,created_at,cancellation_reason,delivery_photo_url,shops(name),order_items(id,quantity,price,products(name_ru,image_url))` +
          `&buyer_id=eq.${encodeURIComponent(currentUserId)}&order=created_at.desc`;
        const data = await supabaseRestGet(path);
        if (isCancelled()) return;
        setOrders(Array.isArray(data) ? data : []);
        setError(null);
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (isCancelled()) return;
        console.error('Ошибка загрузки заказов:', err);
        setError(t('myOrdersPage.errorText'));
      } finally {
        clearTimeout(watchdogTimer);
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [currentUserId, t]
  );

  useEffect(() => {
    let cancelled = false;
    if (currentUserId) {
      fetchOrders({
        showSpinner: !hasLoadedOnceRef.current,
        isCancelled: () => cancelled
      });
      refreshBalance();
    } else {
      setOrders([]);
      setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [currentUserId, fetchOrders, refreshBalance]);

  const handleCancelOrder = async (orderId) => {
    const order = orders.find((o) => o.id === orderId);
    // Новая модель: отмена возможна только из pending / confirmed
    if (!order || !['pending', 'confirmed'].includes(order.status)) {
      alert(t('myOrdersPage.cannotCancel'));
      return;
    }
    if (!window.confirm(t('myOrdersPage.confirmCancel'))) {
      return;
    }
    try {
      setCancellingOrderId(orderId);
      const { data: refundResult, error: refundError } = await supabase
        .rpc('refund_order_payment', { p_order_id: orderId });
      if (refundError || !refundResult?.success) {
        throw refundError || new Error('Refund error');
      }
      await fetchOrders({ showSpinner: false });
      await refreshBalance();
      alert(t('myOrdersPage.cancelSuccess', { amount: order.total_amount }));
    } catch (err) {
      console.error('Ошибка отмены заказа:', err);
      alert(t('myOrdersPage.cancelError', { error: err.message }));
    } finally {
      setCancellingOrderId(null);
    }
  };

  const getStatusBadge = (order) => {
    if (order.status === 'cancelled') {
      if (order.cancellation_reason) {
        return (
          <span style={{ color: '#d32f2f', fontWeight: 'bold', fontSize: '1rem' }}>
            {t('myOrdersPage.statusCancelledBySeller')}
          </span>
        );
      } else {
        return (
          <span style={{ color: '#9e9e9e', fontWeight: 'bold', fontSize: '1rem' }}>
            {t('myOrdersPage.statusCancelledByBuyer')}
          </span>
        );
      }
    }
    const statusMap = {
      pending: { text: t('myOrdersPage.statusPending', 'Новый'), color: '#e91e63' },
      confirmed: { text: t('myOrdersPage.statusConfirmed', 'Принят'), color: '#ff9800' },
      in_delivery: { text: t('myOrdersPage.statusInDelivery', 'В доставке'), color: '#2196f3' },
      completed: { text: t('myOrdersPage.statusCompleted', 'Завершён'), color: '#4caf50' },
      // легаси-алиасы на случай старых строк
      created: { text: t('myOrdersPage.statusPending', 'Новый'), color: '#e91e63' },
      paid: { text: t('myOrdersPage.statusConfirmed', 'Принят'), color: '#ff9800' },
      shipped: { text: t('myOrdersPage.statusInDelivery', 'В доставке'), color: '#2196f3' },
      delivered: { text: t('myOrdersPage.statusCompleted', 'Завершён'), color: '#4caf50' }
    };
    const config = statusMap[order.status] || { text: order.status, color: '#333' };
    return (
      <span style={{
        color: config.color,
        fontWeight: 'bold',
        fontSize: '1rem'
      }}>
        {config.text}
      </span>
    );
  };

  if (loading && orders.length === 0) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>{t('myOrdersPage.loading')}</div>;
  }
  if (error && orders.length === 0) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', color: 'red' }}>
        {error}
        <button
          onClick={() => fetchOrders({ showSpinner: true })}
          style={{ marginTop: '10px', padding: '8px 16px' }}
        >
          {t('myOrdersPage.retry')}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '2.5rem', maxWidth: '800px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '20px', color: '#333' }}>{t('myOrdersPage.title')}</h1>
      {orders.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px', color: '#666' }}>
          <p style={{ fontSize: '1.2rem', marginBottom: '20px' }}>{t('myOrdersPage.emptyTitle')}</p>
          <button
            onClick={() => navigate('/catalog')}
            style={{
              backgroundColor: '#e91e63',
              color: 'white',
              border: 'none',
              padding: '12px 24px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '1rem'
            }}
          >
            {t('myOrdersPage.toCatalog')}
          </button>
        </div>
      ) : (
        orders.map((order) => {
          const orderItem = order.order_items?.[0];
          const product = orderItem?.products;
          const canCancel = order.status === 'pending' || order.status === 'confirmed';
          return (
            <div
              key={order.id}
              style={{
                border: '1px solid #e0e0e0',
                borderRadius: '12px',
                padding: '20px',
                marginBottom: '20px',
                backgroundColor: 'white',
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#333' }}>
                  {t('myOrdersPage.orderNum')}{order.id.substring(0, 8)}
                </h3>
                {getStatusBadge(order)}
              </div>
              <p style={{ color: '#666', marginBottom: '15px' }}>
                {t('myOrdersPage.shop')} {order.shops?.name || '—'}
              </p>
              {product && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '15px',
                  padding: '15px',
                  backgroundColor: '#f9f9f9',
                  borderRadius: '8px',
                  marginBottom: '15px'
                }}>
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.name_ru}
                      style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: '8px' }}
                    />
                  )}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: '600', marginBottom: '5px', fontSize: '1.1rem' }}>
                      {product.name_ru}
                    </div>
                    <div style={{ color: '#666', fontSize: '0.9rem' }}>
                      {orderItem?.quantity} {t('myOrdersPage.pcs')} × {orderItem?.price} UZS
                    </div>
                  </div>
                </div>
              )}
              {order.delivery_photo_url && (
                <div style={{
                  padding: '12px',
                  backgroundColor: '#e8f5e9',
                  borderRadius: '8px',
                  marginBottom: '15px',
                  border: '1px solid #a5d6a7'
                }}>
                  <div style={{ fontWeight: '600', marginBottom: '8px', color: '#2e7d32', fontSize: '0.95rem' }}>
                    {t('myOrdersPage.deliveryPhoto')}
                  </div>
                  <img
                    src={order.delivery_photo_url}
                    alt="Delivery"
                    style={{
                      width: '100%',
                      maxHeight: '300px',
                      objectFit: 'contain',
                      borderRadius: '6px',
                      border: '1px solid #ddd',
                      cursor: 'pointer'
                    }}
                    onClick={() => window.open(order.delivery_photo_url, '_blank')}
                  />
                  <div style={{ fontSize: '0.8rem', color: '#666', marginTop: '6px', textAlign: 'center' }}>
                    {t('myOrdersPage.photoHint')}
                  </div>
                </div>
              )}
              {order.cancellation_reason && (
                <div style={{
                  padding: '10px',
                  backgroundColor: '#ffebee',
                  borderRadius: '8px',
                  marginBottom: '15px',
                  color: '#c62828',
                  fontSize: '0.95rem'
                }}>
                  <strong>{t('myOrdersPage.cancelReason')}</strong> {order.cancellation_reason}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: '#333' }}>
                  {t('myOrdersPage.amount')} {order.total_amount} UZS
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  {canCancel && (
                    <button
                      onClick={() => handleCancelOrder(order.id)}
                      disabled={cancellingOrderId === order.id}
                      style={{
                        backgroundColor: cancellingOrderId === order.id ? '#ccc' : '#ffebee',
                        color: cancellingOrderId === order.id ? '#666' : '#c62828',
                        border: '1px solid #ef9a9a',
                        padding: '10px 20px',
                        borderRadius: '8px',
                        cursor: cancellingOrderId === order.id ? 'not-allowed' : 'pointer',
                        fontWeight: '500',
                        fontSize: '0.9rem'
                      }}
                    >
                      {cancellingOrderId === order.id ? '...' : t('myOrdersPage.cancelBtn')}
                    </button>
                  )}
                  <button
                    onClick={() => navigate(`/order/${order.id}`)}
                    style={{
                      backgroundColor: '#e91e63',
                      color: 'white',
                      border: 'none',
                      padding: '10px 20px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: '500',
                      fontSize: '0.9rem'
                    }}
                  >
                    {t('myOrdersPage.detailsBtn')}
                  </button>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}