// src/pages/OrderPage.jsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../utils/supabaseClient';
import { useTranslation } from 'react-i18next';

const TZ = 'Asia/Tashkent';

export default function OrderPage({ user }) {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const handleCancelOrder = async () => {
    if (cancelling) return;
    if (!window.confirm(t('orderPage.cancelConfirm'))) return;
    try {
      setCancelling(true);
      const { data: refundResult, error: refundError } = await supabase
        .rpc('refund_order_payment', { p_order_id: id });
      if (refundError) throw refundError;
      if (!refundResult || refundResult.success === false) {
        throw new Error(refundResult?.error || t('orderPage.refundError'));
      }
      setOrder((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
      alert(t('orderPage.cancelSuccess', { amount: refundResult.amount ?? order?.total_amount ?? 0 }));
    } catch (err) {
      console.error('Ошибка отмены заказа:', err);
      alert(t('orderPage.cancelError', { error: err?.message || 'Ошибка' }));
    } finally {
      setCancelling(false);
    }
  };

  const renderStatusBadge = (status) => {
    const statusMap = {
      pending: { text: t('orderPage.statusPending', 'Новый'), bg: '#fff8e1', color: '#5d4037' },
      confirmed: { text: t('orderPage.statusConfirmed', 'Принят'), bg: '#e3f2fd', color: '#0d47a1' },
      in_delivery: { text: t('orderPage.statusInDelivery', 'В доставке'), bg: '#f3e5f5', color: '#4a148c' },
      completed: { text: t('orderPage.statusCompleted', 'Завершён'), bg: '#e8f5e9', color: '#1b5e20' },
      cancelled: { text: t('orderPage.statusCancelled', 'Отменён'), bg: '#ffebee', color: '#e53935' },
      // легаси-алиасы
      created: { text: t('orderPage.statusPending', 'Новый'), bg: '#fff8e1', color: '#5d4037' },
      paid: { text: t('orderPage.statusConfirmed', 'Принят'), bg: '#e3f2fd', color: '#0d47a1' },
      shipped: { text: t('orderPage.statusInDelivery', 'В доставке'), bg: '#f3e5f5', color: '#4a148c' },
      delivered: { text: t('orderPage.statusCompleted', 'Завершён'), bg: '#e8f5e9', color: '#1b5e20' }
    };
    const config = statusMap[status] || { text: status, bg: '#f1f3f5', color: '#666' };
    return (
      <span style={{ backgroundColor: config.bg, color: config.color, padding: '5px 10px', borderRadius: '4px', fontSize: '0.8rem', fontWeight: '500' }}>
        {config.text}
      </span>
    );
  };

  useEffect(() => {
    if (!id || !user) {
      setError(t('orderPage.errorNoId'));
      setLoading(false);
      return;
    }
    const fetchOrder = async () => {
      try {
        setLoading(true);
        setError(null);
        const { data: orderData, error: orderError } = await supabase
          .from('orders')
          .select(`*, shops(name, address, phone), order_items (id, quantity, price, products (name_ru, image_url))`)
          .eq('id', id)
          .eq('buyer_id', user.id)
          .single();
        if (orderError || !orderData) {
          setError(t('orderPage.errorNotFound'));
          navigate('/my-orders');
          return;
        }
        setOrder(orderData);
      } catch (err) {
        console.error('Ошибка загрузки заказа:', err);
        setError(t('orderPage.errorLoad', { error: err.message }));
      } finally {
        setLoading(false);
      }
    };
    fetchOrder();
  }, [id, user, navigate, t]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '200px' }}>
        <div style={{ border: '4px solid #f3f3f3', borderTop: '4px solid #e91e63', borderRadius: '50%', width: '30px', height: '30px', animation: 'spin 1s linear infinite' }}></div>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }
  if (error) {
    return (
      <div style={{ backgroundColor: '#ffdddd', color: 'red', padding: '15px', borderRadius: '8px', margin: '20px', textAlign: 'center' }}>
        {error}
        <button onClick={() => navigate('/my-orders')} style={{ marginTop: '10px', padding: '5px 10px' }}>{t('orderPage.backToOrders')}</button>
      </div>
    );
  }
  if (!order) return null;

  const canCancel = order.status === 'pending' || order.status === 'confirmed';
  const locale = i18n.language === 'uz' ? 'uz-UZ' : i18n.language === 'en' ? 'en-US' : 'ru-RU';

  return (
    <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1 style={{ fontSize: '1.5rem', color: '#333', margin: 0 }}>{t('orderPage.title', { id: order.id.substring(0, 8) })}</h1>
        {renderStatusBadge(order.status)}
      </div>
      <div style={{ backgroundColor: 'white', border: '1px solid #eee', borderRadius: '12px', padding: '20px', marginBottom: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
        {/* Информация о магазине */}
        <div style={{ marginBottom: '20px', paddingBottom: '15px', borderBottom: '1px solid #f0f0f0' }}>
          <strong>{t('orderPage.shopLabel')}</strong> {order.shops?.name || '—'} <br />
          <span style={{ color: '#666', fontSize: '0.9rem' }}>
            {order.shops?.address || ''} {order.shops?.phone ? `| ${order.shops.phone}` : ''}
          </span>
        </div>
        {/* Список товаров */}
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ fontSize: '1.1rem', marginBottom: '15px' }}>{t('orderPage.productsTitle')}</h3>
          {order.order_items?.map((item, index) => (
            <div key={item.id} style={{ display: 'flex', alignItems: 'center', padding: '10px 0', borderBottom: index < order.order_items.length - 1 ? '1px solid #eee' : 'none' }}>
              {item.products?.image_url && (
                <img src={item.products.image_url} alt={item.products.name_ru} style={{ width: '60px', height: '60px', borderRadius: '8px', objectFit: 'cover', marginRight: '15px' }} />
              )}
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: '500' }}>{item.products?.name_ru || t('orderPage.productDefault')}</div>
                <div style={{ color: '#666' }}>{t('orderPage.quantity', { count: item.quantity })}</div>
              </div>
              <div style={{ fontWeight: '500', color: '#e91e63' }}>{item.price * item.quantity} UZS</div>
            </div>
          ))}
        </div>
        {/* Итого */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '20px', paddingTop: '15px', borderTop: '2px solid #eee', fontSize: '1.2rem' }}>
          <strong>{t('orderPage.total')}</strong>
          <strong style={{ color: '#e91e63' }}>{order.total_amount} UZS</strong>
        </div>
        {/* Кнопки действий */}
        <div style={{ marginTop: '25px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {canCancel && (
            <button
              onClick={handleCancelOrder}
              disabled={cancelling}
              style={{
                backgroundColor: cancelling ? '#ccc' : '#ffebee',
                color: cancelling ? '#666' : '#c62828',
                border: '1px solid #ef9a9a',
                padding: '10px 20px',
                borderRadius: '8px',
                cursor: cancelling ? 'not-allowed' : 'pointer',
                fontWeight: '500'
              }}
            >
              {cancelling ? t('orderPage.cancelling') : t('orderPage.cancelBtn')}
            </button>
          )}
          <button
            onClick={() => navigate('/my-orders')}
            style={{ backgroundColor: '#f0f0f0', color: '#333', border: 'none', padding: '10px 20px', borderRadius: '8px', cursor: 'pointer', fontWeight: '500' }}
          >
            {t('orderPage.backToList')}
          </button>
        </div>
      </div>
      <div style={{ textAlign: 'center', fontSize: '0.8rem', color: '#999' }}>
        {t('orderPage.dateLabel', {
          date: new Date(order.created_at).toLocaleString(locale, {
            timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
          })
        })}
      </div>
    </div>
  );
}