// src/pages/CheckoutPage.jsx
import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import AddressAutocomplete from '../components/AddressAutocomplete';

const CHECKOUT_TIMEOUT_MS = 20000;
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

function withTimeout(promise, ms, timeoutMessage = 'Превышено время ожидания ответа сервера') {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(timeoutMessage)), ms);
    })
  ]);
}

async function withRetry(fn, retries = 1, delayMs = 600) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastError;
}

function readLocalCart() {
  try {
    const savedCart = localStorage.getItem('cart');
    const parsed = savedCart ? JSON.parse(savedCart) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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
    // Используем anon key при недоступности localStorage или ошибке парсинга
  }
  return null;
}

function getAuthHeaders() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Не заданы VITE_SUPABASE_URL или VITE_SUPABASE_ANON_KEY');
  }
  const accessToken = readStoredAccessToken() || SUPABASE_ANON_KEY;
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };
}

async function callRpcDirect(fnName, payload) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: getAuthHeaders(),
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

async function insertOrderItemDirect(rowPayload) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/order_items`, {
    method: 'POST',
    headers: {
      ...getAuthHeaders(),
      Prefer: 'return=minimal'
    },
    body: JSON.stringify(rowPayload)
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    const errMsg =
      typeof parsed === 'object' && parsed !== null
        ? parsed.message || parsed.error || JSON.stringify(parsed)
        : text || response.statusText;
    throw new Error(`HTTP ${response.status}: ${errMsg}`);
  }
}

export default function CheckoutPage({ user }) {
  const { t } = useTranslation();
  const [cart, setCart] = useState(() => readLocalCart());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientCity, setRecipientCity] = useState('Toşkent');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [deliveryCoordinates, setDeliveryCoordinates] = useState(null);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [giftMessage, setGiftMessage] = useState('');
  const [agreedToOffer, setAgreedToOffer] = useState(false);

  const cities = [
    'Toşkent', 'Samarqand', 'Buxoro', 'Xiva',
    'Namangan', 'Andijon', 'Farg\'ona', 'Nukus', 'Qarşi', 'Termiz'
  ];

  useEffect(() => {
    let cancelled = false;

    const fetchCart = async () => {
      const localItems = readLocalCart();
      if (!cancelled && localItems.length > 0) {
        setCart(localItems);
      }

      if (user?.id) {
        try {
          const { data, error: cartError } = await withRetry(() =>
            withTimeout(
              supabase
                .from('cart')
                .select(`
                  quantity,
                  products (
                    id, name_ru, name_uz, price, image_url, shop_id, description
                  )
                `)
                .eq('user_id', user.id),
              CHECKOUT_TIMEOUT_MS
            )
          );

          if (cancelled) return;

          if (!cartError && Array.isArray(data)) {
            const dbCart = data
              .filter((item) => item.products != null)
              .map((item) => ({
                ...item.products,
                quantity: item.quantity
              }));

            if (dbCart.length > 0) {
              setCart(dbCart);
              try {
                localStorage.setItem('cart', JSON.stringify(dbCart));
              } catch {
                // Игнорируем ошибку локального хранилища
              }
              return;
            }
          }
        } catch (err) {
          console.warn('Ошибка загрузки корзины из БД, используем локальную:', err);
        }
      }

      if (!cancelled) {
        setCart(readLocalCart());
      }
    };

    fetchCart();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const updateCartItem = async (productId, newQuantity) => {
    if (newQuantity <= 0) {
      handleRemove(productId);
      return;
    }

    const updatedCart = cart.map((item) => {
      if (item.id === productId) {
        return { ...item, quantity: newQuantity };
      }
      return item;
    });
    setCart(updatedCart);

    try {
      localStorage.setItem('cart', JSON.stringify(updatedCart));
    } catch {
      // Игнорируем ошибку локального хранилища
    }

    if (user?.id) {
      try {
        await withTimeout(
          supabase
            .from('cart')
            .update({ quantity: newQuantity })
            .eq('user_id', user.id)
            .eq('product_id', productId),
          CHECKOUT_TIMEOUT_MS
        );
      } catch (err) {
        console.warn('Ошибка обновления количества в БД:', err);
      }
    }
  };

  const handleRemove = async (productId) => {
    const updatedCart = cart.filter((item) => item.id !== productId);
    setCart(updatedCart);

    try {
      localStorage.setItem('cart', JSON.stringify(updatedCart));
    } catch {
      // Игнорируем ошибку локального хранилища
    }

    if (user?.id) {
      try {
        await withTimeout(
          supabase
            .from('cart')
            .delete()
            .eq('user_id', user.id)
            .eq('product_id', productId),
          CHECKOUT_TIMEOUT_MS
        );
      } catch (err) {
        console.warn('Ошибка удаления товара из корзины в БД:', err);
      }
    }
  };

  const handleQuantityChange = (productId, change) => {
    const item = cart.find((i) => i.id === productId);
    if (!item) return;
    const newQuantity = Math.max(1, item.quantity + change);
    updateCartItem(productId, newQuantity);
  };

  const handleAddressSelect = (selectedAddress) => {
    setRecipientAddress(selectedAddress.address);
    setDeliveryCoordinates({
      lon: selectedAddress.lon,
      lat: selectedAddress.lat
    });
  };

  const handleOrder = async () => {
    if (loading) return;
    if (!user) { navigate('/login'); return; }
    if (!agreedToOffer) {
      setError(t('checkout.errOfferAgreement') || 'Необходимо согласие с условиями оферты');
      return;
    }
    if (cart.length === 0) { alert(t('checkout.errEmptyCart') || 'Корзина пуста'); return; }
    if (cart.length > 1) { alert(t('checkout.errSingleItem') || 'Заказ может содержать товары только из одного магазина'); return; }

    const finalName = recipientName.trim();
    const finalPhone = recipientPhone.trim();

    if (!finalName) { alert(t('checkout.errName') || 'Укажите имя получателя'); return; }
    if (!finalPhone) { alert(t('checkout.errPhone') || 'Укажите телефон получателя'); return; }
    if (!recipientCity) { alert(t('checkout.errCity') || 'Выберите город'); return; }
    if (!recipientAddress.trim()) { alert(t('checkout.errAddress') || 'Укажите адрес доставки'); return; }

    const item = cart[0];
    const total = Number(item.price) * Number(item.quantity);

    try {
      setLoading(true);
      setError(null);

      const rpcPayload = {
        p_buyer_id: user.id,
        p_shop_id: item.shop_id,
        p_amount: total,
        p_receiver_name: finalName,
        p_receiver_phone: finalPhone,
        p_delivery_city: recipientCity,
        p_delivery_address: recipientAddress.trim(),
        p_delivery_longitude: deliveryCoordinates?.lon ?? null,
        p_delivery_latitude: deliveryCoordinates?.lat ?? null,
        p_delivery_date: deliveryDate || null,
        p_gift_message: giftMessage.trim() || null
      };

      console.log('➡️ Прямой вызов RPC create_order:', rpcPayload);

      const orderResult = await withTimeout(
        callRpcDirect('create_order', rpcPayload),
        CHECKOUT_TIMEOUT_MS
      );

      console.log('⬅️ Ответ RPC create_order:', orderResult);

      if (!orderResult?.success) {
        const msg = orderResult?.error || 'Не удалось создать заказ';
        alert((t('productCard.orderError') || 'Ошибка заказа: ') + msg);
        setError(msg);
        return;
      }

      const orderId = orderResult.order_id;

      console.log('➡️ Прямая вставка в order_items для заказа:', orderId);

      try {
        await withRetry(() =>
          withTimeout(
            insertOrderItemDirect({
              order_id: orderId,
              product_id: item.id,
              quantity: item.quantity,
              price: item.price
            }),
            CHECKOUT_TIMEOUT_MS
          )
        );
        console.log('⬅️ Вставка в order_items успешна');
      } catch (itemsErr) {
        console.error('❌ Ошибка вставки в order_items:', itemsErr);
        await withTimeout(
          callRpcDirect('refund_order_payment', { p_order_id: orderId }),
          CHECKOUT_TIMEOUT_MS
        );
        throw itemsErr;
      }

      try {
        localStorage.removeItem('cart');
      } catch {
        // Игнорируем ошибку локального хранилища
      }
      setCart([]);

      if (user?.id) {
        supabase
          .from('cart')
          .delete()
          .eq('user_id', user.id)
          .then(({ error: clearErr }) => {
            if (clearErr) {
              console.warn('Ошибка очистки корзины в БД после заказа:', clearErr);
            }
          });
      }

      const formattedTotal = total.toLocaleString('ru-RU');
      const formattedBalance =
        orderResult.new_buyer_balance != null
          ? Number(orderResult.new_buyer_balance).toLocaleString('ru-RU')
          : '—';

      const translated = t('checkout.successAlert', {
        total: formattedTotal,
        balance: formattedBalance,
        name: item.name_ru || item.name_uz || item.name || '',
        receiver: finalName,
        phone: finalPhone
      });

      const finalAlertText =
        translated && !translated.includes('{{total}}') && !translated.includes('{{balance}}')
          ? translated
          : `✅ Заказ оформлен!\n💰 Сумма ${formattedTotal} UZS списана с вашего баланса.\n💰 Новый баланс: ${formattedBalance} UZS`;

      alert(finalAlertText);
      navigate('/my-orders');
    } catch (err) {
      console.error('❌ Ошибка оформления заказа:', err);
      setError((t('common.error') || 'Ошибка') + `: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const calculateTotal = () => {
    return cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  };

  if (cart.length === 0) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#fdfbfb', borderRadius: '12px', margin: '20px auto', maxWidth: '600px', border: '1px solid #eee' }}>
        <h2 style={{ color: '#555', marginBottom: '15px' }}>{t('checkout.emptyTitle') || 'Ваша корзина пуста'}</h2>
        <p style={{ color: '#777', marginBottom: '25px' }}>{t('checkout.emptySubtitle') || 'Добавьте прекрасные цветы или подарки из каталога'}</p>
        <button
          onClick={() => navigate('/catalog')}
          style={{ backgroundColor: '#802c3d', color: 'white', border: 'none', padding: '12px 24px', borderRadius: '8px', cursor: 'pointer', fontSize: '1rem', fontWeight: '500' }}
        >
          {t('checkout.toCatalog') || 'Перейти в каталог'}
        </button>
      </div>
    );
  }

  const isSubmitDisabled = loading || !agreedToOffer;

  return (
    <div style={{ padding: '2rem 1rem', maxWidth: '800px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '1.8rem', marginBottom: '8px', color: '#2c2c2c', textAlign: 'center' }}>{t('checkout.title') || 'Оформление заказа'}</h1>
      <p style={{ textAlign: 'center', color: '#666', marginBottom: '25px', fontSize: '0.95rem' }}>{t('checkout.subtitle') || 'Прямая покупка у продавца с гарантией качества'}</p>

      <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '12px', marginBottom: '20px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', border: '1px solid #eee' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: '15px', borderBottom: '2px solid #802c3d', paddingBottom: '10px', color: '#2c2c2c' }}>{t('checkout.productsHeader') || 'Товары в заказе'}</h2>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {cart.map((item) => (
            <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', backgroundColor: '#fcf8f8', borderRadius: '8px', border: '1px solid #f2e6e6', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1 1 200px' }}>
                {item.image_url && (
                  <img src={item.image_url} alt={item.name_ru || item.name} style={{ width: '60px', height: '60px', objectFit: 'cover', borderRadius: '6px', flexShrink: 0 }} />
                )}
                <div>
                  <div style={{ fontWeight: '600', color: '#333', fontSize: '0.95rem', marginBottom: '4px' }}>{item.name_ru || item.name}</div>
                  <div style={{ color: '#802c3d', fontWeight: '500', fontSize: '0.9rem' }}>{Number(item.price || 0).toLocaleString()} UZS</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '15px', justifyContent: 'flex-end', flex: '1 1 auto' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#fff', padding: '4px 8px', borderRadius: '6px', border: '1px solid #ddd' }}>
                  <button onClick={() => handleQuantityChange(item.id, -1)} style={{ width: '24px', height: '24px', backgroundColor: '#f5f5f5', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>-</button>
                  <span style={{ width: '24px', textAlign: 'center', fontSize: '0.95rem', fontWeight: '600' }}>{item.quantity}</span>
                  <button onClick={() => handleQuantityChange(item.id, 1)} style={{ width: '24px', height: '24px', backgroundColor: '#f5f5f5', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>+</button>
                </div>

                <button onClick={() => handleRemove(item.id)} style={{ backgroundColor: '#fdf2f2', color: '#c93b3b', border: 'none', padding: '8px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '500' }}>
                  {t('checkout.delete') || 'Удалить'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '12px', marginBottom: '20px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', border: '1px solid #eee' }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: '15px', borderBottom: '2px solid #802c3d', paddingBottom: '10px', color: '#2c2c2c' }}>{t('checkout.receiverTitle') || 'Данные получателя'}</h2>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500', color: '#444', fontSize: '0.9rem' }}>{t('checkout.receiverName') || 'Имя получателя *'}</label>
          <input type="text" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder={t('checkout.receiverNamePlaceholder') || 'ФИО получателя'} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box', outline: 'none' }} />
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500', color: '#444', fontSize: '0.9rem' }}>{t('checkout.receiverPhone') || 'Телефон получателя *'}</label>
          <input type="tel" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} placeholder="+998 90 123 45 67" style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box', outline: 'none' }} />
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500', color: '#444', fontSize: '0.9rem' }}>{t('checkout.deliveryCity') || 'Город доставки'}</label>
          <select value={recipientCity} onChange={(e) => setRecipientCity(e.target.value)} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box', backgroundColor: '#fff', outline: 'none' }}>
            {cities.map((city) => (<option key={city} value={city}>{city}</option>))}
          </select>
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500', color: '#444', fontSize: '0.9rem' }}>{t('checkout.deliveryAddress') || 'Адрес доставки *'}</label>
          <AddressAutocomplete
            onSelect={handleAddressSelect}
            placeholder={t('checkout.addressPlaceholder') || 'Улица, дом, квартира'}
            initialValue={recipientAddress}
          />
          {deliveryCoordinates && deliveryCoordinates.lat != null && deliveryCoordinates.lon != null && (
            <div style={{ fontSize: '0.85rem', color: '#2e7d32', marginTop: '6px' }}>
              ✓ Координаты определены
            </div>
          )}
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500', color: '#444', fontSize: '0.9rem' }}>{t('checkout.deliveryDate') || 'Дата и время доставки'}</label>
          <input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} min={new Date().toISOString().split('T')[0]} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box', outline: 'none' }} />
        </div>

        <div style={{ marginBottom: '10px' }}>
          <label style={{ display: 'block', marginBottom: '6px', fontWeight: '500', color: '#444', fontSize: '0.9rem' }}>{t('checkout.giftMessage') || 'Открытка / Пожелание к подарку'}</label>
          <textarea value={giftMessage} onChange={(e) => setGiftMessage(e.target.value)} placeholder={t('checkout.giftPlaceholder') || 'Текст пожелания для получателя...'} rows="3" style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box', resize: 'vertical', outline: 'none' }} />
        </div>
      </div>

      <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '12px', marginBottom: '20px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', textAlign: 'center', border: '1px solid #eee' }}>
        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#802c3d', marginBottom: '20px' }}>
          {t('checkout.total', { total: calculateTotal().toLocaleString() }) || `Итого: ${calculateTotal().toLocaleString()} UZS`}
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', gap: '10px', marginBottom: '20px', textAlign: 'left', backgroundColor: '#fcf8f8', padding: '12px', borderRadius: '8px', border: '1px solid #f2e6e6' }}>
          <input
            id="offer-agreement"
            type="checkbox"
            checked={agreedToOffer}
            onChange={(e) => setAgreedToOffer(e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', cursor: 'pointer', accentColor: '#802c3d' }}
          />
          <label htmlFor="offer-agreement" style={{ fontSize: '0.9rem', color: '#444', cursor: 'pointer', lineHeight: '1.4' }}>
            {t('checkout.offerAgreement') || 'Я ознакомлен и согласен с условиями'}{' '}
            <Link
              to="/offer"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: '#802c3d', textDecoration: 'underline', fontWeight: '500' }}
            >
              Публичной оферты
            </Link>.
          </label>
        </div>

        {error && (
          <div style={{ backgroundColor: '#fdf2f2', color: '#c93b3b', padding: '12px', borderRadius: '8px', marginBottom: '15px', fontSize: '0.9rem' }}>{error}</div>
        )}

        <button
          onClick={handleOrder}
          disabled={isSubmitDisabled}
          style={{
            backgroundColor: isSubmitDisabled ? '#ccc' : '#802c3d',
            color: 'white',
            border: 'none',
            padding: '14px 40px',
            borderRadius: '8px',
            cursor: isSubmitDisabled ? 'not-allowed' : 'pointer',
            fontSize: '1.05rem',
            fontWeight: '600',
            width: '100%',
            marginBottom: '10px',
            transition: 'background-color 0.2s'
          }}
        >
          {loading ? (t('checkout.processing') || 'Обработка...') : (t('checkout.submitOrder') || 'Оформить сюрприз')}
        </button>
        <button
          onClick={() => navigate(-1)}
          style={{ backgroundColor: '#777', color: 'white', border: 'none', padding: '10px 25px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.95rem', width: '100%' }}
        >
          {t('checkout.back') || 'Назад'}
        </button>
      </div>
    </div>
  );
}