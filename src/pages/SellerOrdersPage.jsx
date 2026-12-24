// src/pages/SellerOrdersPage.jsx
// Модель статусов: pending → confirmed → in_delivery → completed (+ cancelled из pending/confirmed)
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase, supabaseRestGet } from '../utils/supabaseClient';
import { fetchShopBalance } from '../utils/balance';

const ACTION_TIMEOUT_MS = 10000;
const TZ = 'Asia/Tashkent';

function withTimeout(promise, ms, timeoutMessage = 'Превышено время ожидания ответа сервера') {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(timeoutMessage)), ms);
    })
  ]);
}

// Функция для воспроизведения звука нового заказа
const playOrderSound = () => {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.frequency.value = 600;
    oscillator.type = 'square';
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 1);
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 1);
  } catch (err) {
    console.error('Ошибка воспроизведения звука заказа:', err);
  }
};

// Функция для браузерных уведомлений
const showBrowserNotification = (title, body) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, {
      body: body,
      icon: '/logo.png',
      badge: '/badge.png'
    });
  }
};

export default function SellerOrdersPage({ activeShop }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('active');
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [rejectingOrderId, setRejectingOrderId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [deliveryOrderId, setDeliveryOrderId] = useState(null);
  const [deliveryPhotoFile, setDeliveryPhotoFile] = useState(null);
  const [uploadingDelivery, setUploadingDelivery] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [notificationPermission, setNotificationPermission] = useState('default');
  const activeShopId = activeShop?.id || null;
  const hasLoadedOnceRef = useRef(false);

  // Запрос разрешения на уведомления
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then((permission) => {
        setNotificationPermission(permission);
      });
    } else if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  const refreshBalance = useCallback(async () => {
    if (!activeShopId) return;
    try {
      const newBalance = await withTimeout(fetchShopBalance(activeShopId), ACTION_TIMEOUT_MS);
      setBalance(newBalance);
    } catch (err) {
      console.warn('Ошибка обновления баланса магазина:', err);
    }
  }, [activeShopId]);

  const fetchOrders = useCallback(
    async ({ showSpinner = true, isCancelled = () => false } = {}) => {
      if (!activeShopId) {
        if (!isCancelled()) {
          setLoading(false);
          setOrders([]);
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
          setError('Не удалось загрузить заказы (превышено время ожидания)');
        }
      }, 8000);
      try {
        const path =
          `/orders?select=id,total_amount,status,created_at,cancellation_reason,delivery_address,receiver_name,receiver_phone,delivery_city,delivery_longitude,delivery_latitude,delivery_photo_url,buyer_id,order_items(id,quantity,price,products(name_ru,image_url))` +
          `&shop_id=eq.${encodeURIComponent(activeShopId)}&order=created_at.desc`;
        const data = await supabaseRestGet(path);
        if (isCancelled()) return;
        setOrders(Array.isArray(data) ? data : []);
        setError(null);
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (isCancelled()) return;
        console.error('Ошибка загрузки заказов продавца:', err);
        setError('Не удалось загрузить заказы');
      } finally {
        clearTimeout(watchdogTimer);
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [activeShopId]
  );

  useEffect(() => {
    let cancelled = false;
    if (activeShopId) {
      fetchOrders({
        showSpinner: !hasLoadedOnceRef.current,
        isCancelled: () => cancelled
      });
      refreshBalance();
    } else {
      hasLoadedOnceRef.current = false;
      setLoading(false);
      setOrders([]);
    }
    return () => {
      cancelled = true;
    };
  }, [activeShopId, fetchOrders, refreshBalance]);

  // Real-time подписка на новые заказы
  useEffect(() => {
    if (!activeShopId) return;
    const channel = supabase
      .channel(`shop-orders:${activeShopId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'orders',
          filter: `shop_id=eq.${activeShopId}`
        },
        (payload) => {
          setOrders((prev) => {
            if (prev.some((order) => order.id === payload.new.id)) {
              return prev;
            }
            return [payload.new, ...prev];
          });
          playOrderSound();
          if (document.hidden) {
            showBrowserNotification(
              '🛒 Новый заказ!',
              `Заказ #${payload.new.id.substring(0, 8)} на сумму ${payload.new.total_amount} UZS`
            );
          } else {
            setTimeout(() => {
              alert(`🛒 Новый заказ!\n\nЗаказ #${payload.new.id.substring(0, 8)}\nСумма: ${payload.new.total_amount} UZS`);
            }, 500);
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeShopId]);

  const openRejectModal = (orderId) => {
    setSelectedOrderId(orderId);
    setRejectReason('');
    setShowRejectModal(true);
  };

  const handleRejectOrder = async () => {
    if (!selectedOrderId || rejectingOrderId) return;
    if (!rejectReason.trim()) {
      alert('Пожалуйста, укажите причину отмены');
      return;
    }
    try {
      setRejectingOrderId(selectedOrderId);
      const { data: refundResult, error: refundError } = await withTimeout(
        supabase.rpc('refund_order_payment', { p_order_id: selectedOrderId }),
        ACTION_TIMEOUT_MS
      );
      if (refundError || !refundResult?.success) {
        throw refundError || new Error(refundResult?.error || 'Ошибка возврата средств');
      }
      const { error: updateError } = await withTimeout(
        supabase
          .from('orders')
          .update({ cancellation_reason: rejectReason.trim() })
          .eq('id', selectedOrderId),
        ACTION_TIMEOUT_MS
      );
      if (updateError) {
        throw updateError;
      }
      setShowRejectModal(false);
      setSelectedOrderId(null);
      setRejectReason('');
      await fetchOrders({ showSpinner: false });
      await refreshBalance();
      alert('✅ Заказ отклонён, средства возвращены покупателю.');
    } catch (err) {
      console.error('Ошибка при отклонении заказа:', err);
      alert(`Ошибка: ${err.message}`);
    } finally {
      setRejectingOrderId(null);
    }
  };

  const updateOrderStatus = async (orderId, newStatus) => {
    if (!orderId) {
      alert('Ошибка: не передан ID заказа!');
      return;
    }
    if (updatingOrderId) return;
    if (newStatus === 'completed') {
      openDeliveryModal(orderId);
      return;
    }
    try {
      setUpdatingOrderId(orderId);
      const { error: statusError } = await withTimeout(
        supabase.rpc('update_order_status', {
          p_order_id: orderId,
          p_new_status: newStatus
        }),
        ACTION_TIMEOUT_MS
      );
      if (statusError) throw statusError;
      await fetchOrders({ showSpinner: false });
      await refreshBalance();
    } catch (err) {
      console.error('Ошибка обновления статуса:', err);
      alert(`Ошибка: ${err.message}`);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const openDeliveryModal = (orderId) => {
    setDeliveryOrderId(orderId);
    setDeliveryPhotoFile(null);
    setShowDeliveryModal(true);
  };

  const handleConfirmDelivery = async () => {
    if (!deliveryOrderId || uploadingDelivery) return;
    if (!deliveryPhotoFile) {
      alert('Пожалуйста, сделайте или прикрепите фото подтверждения доставки');
      return;
    }
    try {
      setUploadingDelivery(true);
      const currentOrder = orders.find((o) => o.id === deliveryOrderId);
      const fileExt = deliveryPhotoFile.name.split('.').pop() || 'jpg';
      const fileName = `${deliveryOrderId}_${Date.now()}.${fileExt}`;
      const { error: uploadError } = await withTimeout(
        supabase.storage
          .from('delivery-photos')
          .upload(fileName, deliveryPhotoFile),
        15000
      );
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage
        .from('delivery-photos')
        .getPublicUrl(fileName);
      const { data, error: completeError } = await withTimeout(
        supabase.rpc('complete_order_delivery', {
          p_order_id: deliveryOrderId,
          p_delivery_photo_url: publicUrl
        }),
        ACTION_TIMEOUT_MS
      );
      if (completeError) throw completeError;
      if (!data?.success) {
        alert('Ошибка: ' + data?.error);
        return;
      }
      const receivedAmount =
        parseFloat(data.total_amount ?? data.order_amount ?? currentOrder?.total_amount) || 0;
      const debtAmount =
        parseFloat(data.platform_share) > 0
          ? parseFloat(data.platform_share)
          : Math.round(receivedAmount * 0.05 * 100) / 100;
      setShowDeliveryModal(false);
      setDeliveryOrderId(null);
      setDeliveryPhotoFile(null);
      await fetchOrders({ showSpinner: false });
      await refreshBalance();
      alert(
        `✅ Доставка подтверждена, заказ завершён!\n\n` +
        `💰 Эскроу поступил в кошелёк магазина: ${receivedAmount.toLocaleString('ru-RU')} UZS\n` +
        `📌 Начислен долг платформе (5%): ${debtAmount.toLocaleString('ru-RU')} UZS`
      );
    } catch (err) {
      console.error('Ошибка подтверждения доставки:', err);
      alert(`Ошибка: ${err.message}`);
    } finally {
      setUploadingDelivery(false);
    }
  };

  const openChatWithBuyer = (buyerId) => {
    navigate(`/chat/${buyerId}`);
  };

  const get2gisLink = (order) => {
    const city = (order.delivery_city || 'Ташкент').toLowerCase();
    if (
      activeShop?.latitude && activeShop?.longitude &&
      order.delivery_latitude && order.delivery_longitude
    ) {
      return `https://2gis.uz/${city}/route/from/${activeShop.longitude},${activeShop.latitude}/to/${order.delivery_longitude},${order.delivery_latitude}`;
    }
    if (order.delivery_latitude && order.delivery_longitude) {
      return `https://2gis.uz/${city}/geo/${order.delivery_longitude},${order.delivery_latitude}`;
    }
    if (order.delivery_address) {
      const address = encodeURIComponent(order.delivery_address);
      return `https://2gis.uz/${city}/search/${address}`;
    }
    return `https://2gis.uz/${city}`;
  };

  const getStatusBadge = (order) => {
    if (order.status === 'cancelled') {
      if (order.cancellation_reason) {
        return <span style={{ color: '#d32f2f', fontWeight: 'bold' }}>Отклонён продавцом</span>;
      } else {
        return <span style={{ color: '#9e9e9e', fontWeight: 'bold' }}>Отменён покупателем</span>;
      }
    }
    const statusMap = {
      pending: { text: 'Ожидает подтверждения', color: '#ff9800' },
      confirmed: { text: 'Подтверждён', color: '#2196f3' },
      in_delivery: { text: 'В доставке', color: '#9c27b0' },
      completed: { text: 'Завершён', color: '#4caf50' }
    };
    const config = statusMap[order.status] || { text: order.status, color: '#333' };
    return <span style={{ color: config.color, fontWeight: 'bold' }}>{config.text}</span>;
  };

  const filteredOrders = orders.filter((order) => {
    if (activeTab === 'active') {
      return ['pending', 'confirmed', 'in_delivery'].includes(order.status);
    } else {
      return ['completed', 'cancelled'].includes(order.status);
    }
  });

  if (!activeShop) {
    return (
      <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto', boxSizing: 'border-box' }}>
        <h1 style={{ fontSize: '1.75rem', marginBottom: '20px', color: '#333' }}>Заказы</h1>
        <div style={{
          textAlign: 'center',
          padding: '60px 20px',
          backgroundColor: 'white',
          borderRadius: '12px',
          border: '2px dashed #e91e63',
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)'
        }}>
          <div style={{ fontSize: '3rem', marginBottom: '15px' }}>📦</div>
          <h2 style={{ color: '#333', marginBottom: '10px' }}>У вас пока нет магазинов</h2>
          <p style={{ color: '#666', marginBottom: '25px' }}>Создайте свой первый магазин, чтобы принимать и обрабатывать заказы.</p>
          <button
            onClick={() => navigate('/manage-shops')}
            style={{
              backgroundColor: '#e91e63',
              color: 'white',
              border: 'none',
              padding: '12px 24px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '1rem',
              fontWeight: '600'
            }}
          >
            + Создать магазин
          </button>
        </div>
      </div>
    );
  }
  if (loading && orders.length === 0) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>Загрузка заказов магазина...</div>;
  }
  if (error && orders.length === 0) {
    return (
      <div style={{ padding: '30px', textAlign: 'center', color: '#d32f2f' }}>
        <div style={{ marginBottom: '15px' }}>{error}</div>
        <button
          onClick={() => fetchOrders({ showSpinner: true })}
          style={{
            padding: '10px 20px',
            backgroundColor: '#e91e63',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            fontWeight: '600'
          }}
        >
          🔄 {t('shopsPage.retry') || 'Повторить'}
        </button>
      </div>
    );
  }

  return (
    <div className="seller-orders-page" style={{ width: '100%', maxWidth: '100%', padding: '16px', margin: '0 auto', boxSizing: 'border-box' }}>
      <h1 style={{ fontSize: '1.75rem', marginBottom: '20px', color: '#333', wordBreak: 'break-word' }}>
        {t('sellerOrdersPage.title')}{activeShop.name}
      </h1>
      {notificationPermission === 'denied' && (
        <div style={{ padding: '10px', backgroundColor: '#fff3cd', borderRadius: '8px', marginBottom: '15px', fontSize: '0.9rem', boxSizing: 'border-box' }}>
          {t('sellerOrdersPage.notificationsDisabled')}
        </div>
      )}
      {/* Переключение вкладок */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', width: '100%', marginBottom: '20px', backgroundColor: '#f0f0f0', padding: '4px', borderRadius: '10px', boxSizing: 'border-box' }}>
        <button
          onClick={() => setActiveTab('active')}
          style={{
            width: '100%',
            padding: '12px 8px',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 'bold',
            fontSize: '1rem',
            backgroundColor: activeTab === 'active' ? '#e91e63' : 'transparent',
            color: activeTab === 'active' ? 'white' : '#333',
            transition: 'all 0.2s ease',
            boxSizing: 'border-box',
            textAlign: 'center',
            whiteSpace: 'nowrap'
          }}
        >
          {t('sellerOrdersPage.activeTab')}
        </button>
        <button
          onClick={() => setActiveTab('archive')}
          style={{
            width: '100%',
            padding: '12px 8px',
            borderRadius: '8px',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 'bold',
            fontSize: '1rem',
            backgroundColor: activeTab === 'archive' ? '#e91e63' : 'transparent',
            color: activeTab === 'archive' ? 'white' : '#333',
            transition: 'all 0.2s ease',
            boxSizing: 'border-box',
            textAlign: 'center',
            whiteSpace: 'nowrap'
          }}
        >
          {t('sellerOrdersPage.archiveTab')}
        </button>
      </div>
      {error && <div style={{ color: 'red', marginBottom: '15px' }}>{error}</div>}
      {filteredOrders.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px', color: '#666', backgroundColor: 'white', borderRadius: '12px', border: '1px solid #e0e0e0' }}>
          <p style={{ fontSize: '1.1rem' }}>{t('sellerOrdersPage.noOrders')}</p>
        </div>
      ) : (
        filteredOrders.map((order) => {
          const orderItem = order.order_items?.[0];
          const product = orderItem?.products;
          const isBusy = updatingOrderId === order.id || rejectingOrderId === order.id;
          return (
            <div
              key={order.id}
              style={{
                border: '1px solid #e0e0e0',
                borderRadius: '12px',
                padding: '16px',
                marginBottom: '20px',
                backgroundColor: 'white',
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                boxSizing: 'border-box',
                width: '100%'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '1rem' }}>
                  Заказ #{order.id.substring(0, 8)}
                </h3>
                <span style={{ fontSize: '0.8rem', color: '#888' }}>
                  {new Date(order.created_at).toLocaleString('ru-RU', { timeZone: TZ })}
                </span>
              </div>
              {product && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '10px',
                  backgroundColor: '#f9f9f9',
                  borderRadius: '8px',
                  marginBottom: '12px'
                }}>
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.name_ru}
                      style={{ width: '50px', height: '50px', objectFit: 'cover', borderRadius: '6px' }}
                    />
                  )}
                  <div>
                    <div style={{ fontWeight: '600', marginBottom: '4px', fontSize: '0.95rem' }}>{product.name_ru}</div>
                    <div style={{ color: '#666', fontSize: '0.85rem' }}>
                      {orderItem?.quantity} шт. × {orderItem?.price} UZS
                    </div>
                  </div>
                </div>
              )}
              <div style={{
                backgroundColor: '#e3f2fd',
                padding: '10px',
                borderRadius: '8px',
                marginBottom: '12px',
                fontSize: '0.85rem',
                color: '#0d47a1',
                boxSizing: 'border-box'
              }}>
                <div>🏙️ <strong>Город:</strong> {order.delivery_city || 'Не указан'}</div>
                <div>📍 <strong>Адрес:</strong> {order.delivery_address || 'Не указан'}</div>
                <div>👤 <strong>Получатель:</strong> {order.receiver_name || '—'}</div>
                <div>📞 <strong>Телефон:</strong> {order.receiver_phone || '—'}</div>
                {(order.delivery_address || (order.delivery_latitude && order.delivery_longitude)) && (
                  <a
                    href={get2gisLink(order)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      marginTop: '8px',
                      padding: '6px 12px',
                      backgroundColor: '#ffffff',
                      color: '#0369a1',
                      borderRadius: '6px',
                      fontSize: '0.85rem',
                      textDecoration: 'none',
                      fontWeight: '500',
                      border: '1px solid #bae6fd'
                    }}
                  >
                    🗺️ Маршрут в 2GIS
                  </a>
                )}
              </div>
              {order.cancellation_reason && (
                <div style={{
                  padding: '10px',
                  backgroundColor: '#ffebee',
                  borderRadius: '8px',
                  marginBottom: '12px',
                  color: '#c62828',
                  fontSize: '0.85rem'
                }}>
                  <strong>Причина отмены:</strong> {order.cancellation_reason}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div style={{ fontSize: '1rem', fontWeight: 'bold' }}>
                  Сумма: {order.total_amount} UZS
                </div>
                <div>
                  Статус: {getStatusBadge(order)}
                </div>
              </div>
              {order.status === 'pending' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px', width: '100%', boxSizing: 'border-box' }}>
                  <button
                    disabled={isBusy}
                    onClick={() => updateOrderStatus(order.id, 'confirmed')}
                    style={{
                      width: '100%',
                      backgroundColor: isBusy ? '#9e9e9e' : '#4caf50',
                      color: 'white',
                      border: 'none',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: isBusy ? 'not-allowed' : 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    {updatingOrderId === order.id ? '⏳ Сохранение...' : '✅ Принять заказ'}
                  </button>
                  <button
                    disabled={isBusy}
                    onClick={() => openRejectModal(order.id)}
                    style={{
                      width: '100%',
                      backgroundColor: '#ffebee',
                      color: '#c62828',
                      border: '1px solid #ef9a9a',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: isBusy ? 'not-allowed' : 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    ❌ Отклонить заказ
                  </button>
                  <button
                    onClick={() => openChatWithBuyer(order.buyer_id)}
                    style={{
                      width: '100%',
                      backgroundColor: '#2196f3',
                      color: 'white',
                      border: 'none',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    💬 Написать покупателю
                  </button>
                </div>
              )}
              {order.status === 'confirmed' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px', width: '100%', boxSizing: 'border-box' }}>
                  <button
                    disabled={isBusy}
                    onClick={() => updateOrderStatus(order.id, 'in_delivery')}
                    style={{
                      width: '100%',
                      backgroundColor: isBusy ? '#90caf9' : '#2196f3',
                      color: 'white',
                      border: 'none',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: isBusy ? 'not-allowed' : 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    {updatingOrderId === order.id ? '⏳ Отправка...' : '📦 Отправить заказ'}
                  </button>
                  <button
                    disabled={isBusy}
                    onClick={() => openRejectModal(order.id)}
                    style={{
                      width: '100%',
                      backgroundColor: '#ffebee',
                      color: '#c62828',
                      border: '1px solid #ef9a9a',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: isBusy ? 'not-allowed' : 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    ❌ Отклонить заказ
                  </button>
                  <button
                    onClick={() => openChatWithBuyer(order.buyer_id)}
                    style={{
                      width: '100%',
                      backgroundColor: '#2196f3',
                      color: 'white',
                      border: 'none',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    💬 Написать покупателю
                  </button>
                </div>
              )}
              {order.status === 'in_delivery' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px', width: '100%', boxSizing: 'border-box' }}>
                  <button
                    disabled={isBusy || uploadingDelivery}
                    onClick={() => openDeliveryModal(order.id)}
                    style={{
                      width: '100%',
                      backgroundColor: '#4caf50',
                      color: 'white',
                      border: 'none',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    📸 Доставлено (сделать фото)
                  </button>
                  <button
                    onClick={() => openChatWithBuyer(order.buyer_id)}
                    style={{
                      width: '100%',
                      backgroundColor: '#2196f3',
                      color: 'white',
                      border: 'none',
                      padding: '14px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: '1rem',
                      textAlign: 'center',
                      boxSizing: 'border-box'
                    }}
                  >
                    💬 Написать покупателю
                  </button>
                </div>
              )}
            </div>
          );
        })
      )}
      {/* Модальное окно отклонения заказа */}
      {showRejectModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 2000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: 'white',
            padding: '20px',
            borderRadius: '12px',
            maxWidth: '400px',
            width: '100%',
            boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            boxSizing: 'border-box'
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '15px' }}>Причина отклонения заказа</h3>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Укажите причину (например: нет в наличии)"
              rows={4}
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid #ccc',
                marginBottom: '15px',
                resize: 'vertical',
                boxSizing: 'border-box'
              }}
            />
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  if (!rejectingOrderId) {
                    setShowRejectModal(false);
                  }
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: '1px solid #ccc',
                  backgroundColor: 'white',
                  cursor: 'pointer'
                }}
              >
                Отмена
              </button>
              <button
                onClick={handleRejectOrder}
                disabled={rejectingOrderId !== null}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#d32f2f',
                  color: 'white',
                  cursor: rejectingOrderId !== null ? 'not-allowed' : 'pointer',
                  fontWeight: '500'
                }}
              >
                {rejectingOrderId ? 'Отправка...' : 'Подтвердить отказ'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Модальное окно подтверждения доставки */}
      {showDeliveryModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 2000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: 'white',
            padding: '20px',
            borderRadius: '12px',
            maxWidth: '400px',
            width: '100%',
            boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            boxSizing: 'border-box'
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '15px' }}>Подтверждение доставки</h3>
            <p style={{ fontSize: '0.9rem', color: '#666', marginBottom: '15px' }}>
              Сделайте фото получателя с товаром через камеру или выберите файл для завершения заказа. Эскроу поступит в кошелёк магазина, комиссия 5% будет начислена как долг платформе.
            </p>
            <div style={{ marginBottom: '15px' }}>
              <label style={{
                display: 'block',
                width: '100%',
                padding: '12px',
                backgroundColor: '#2196f3',
                color: 'white',
                textAlign: 'center',
                borderRadius: '8px',
                fontWeight: 'bold',
                cursor: 'pointer',
                boxSizing: 'border-box'
              }}>
                📷 Сделать фото / Выбрать из галереи
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setDeliveryPhotoFile(file);
                    }
                  }}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
            {deliveryPhotoFile && (
              <div style={{ marginBottom: '15px', fontSize: '0.85rem', color: '#333', textAlign: 'center' }}>
                📁 Выбран файл: <strong>{deliveryPhotoFile.name}</strong> ({Math.round(deliveryPhotoFile.size / 1024)} KB)
              </div>
            )}
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  if (!uploadingDelivery) {
                    setShowDeliveryModal(false);
                  }
                }}
                style={{
                  padding: '10px 16px',
                  borderRadius: '8px',
                  border: '1px solid #ccc',
                  backgroundColor: 'white',
                  cursor: 'pointer'
                }}
              >
                Отмена
              </button>
              <button
                onClick={handleConfirmDelivery}
                disabled={uploadingDelivery}
                style={{
                  padding: '10px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#4caf50',
                  color: 'white',
                  cursor: uploadingDelivery ? 'not-allowed' : 'pointer',
                  fontWeight: '500'
                }}
              >
                {uploadingDelivery ? 'Загрузка...' : 'Подтвердить доставку'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}