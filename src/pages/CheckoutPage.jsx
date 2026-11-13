// src/pages/CheckoutPage.jsx
import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import AddressAutocomplete from '../components/AddressAutocomplete';

export default function CheckoutPage({ user }) {
  const { t } = useTranslation();
  const [cart, setCart] = useState([]);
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
    'Namangan', 'Andijon', 'Farg\'ona', 'Nukus', 'Qarşi', ' Termiz'
  ];

  useEffect(() => {
    const savedCart = localStorage.getItem('cart');
    setCart(savedCart ? JSON.parse(savedCart) : []);
  }, []);

  const calculateTotal = () => {
    return cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  };

  const handleRemove = (productId) => {
    const updatedCart = cart.filter(item => item.id !== productId);
    localStorage.setItem('cart', JSON.stringify(updatedCart));
    setCart(updatedCart);
  };

  const handleQuantityChange = (productId, change) => {
    const updatedCart = cart.map(item => {
      if (item.id === productId) {
        const newQuantity = Math.max(1, item.quantity + change);
        return { ...item, quantity: newQuantity };
      }
      return item;
    });
    localStorage.setItem('cart', JSON.stringify(updatedCart));
    setCart(updatedCart);
  };

  const handleAddressSelect = (selectedAddress) => {
    setRecipientAddress(selectedAddress.address);
    setDeliveryCoordinates({
      lon: selectedAddress.lon,
      lat: selectedAddress.lat
    });
  };

  const handleOrder = async () => {
    if (!user) { navigate('/login'); return; }
    if (!agreedToOffer) {
      setError('Пожалуйста, подтвердите согласие с условиями Публичной оферты.');
      return;
    }
    if (cart.length === 0) { alert(t('checkout.errEmptyCart')); return; }
    if (cart.length > 1) { alert(t('checkout.errSingleItem')); return; }

    const finalName = recipientName.trim();
    const finalPhone = recipientPhone.trim();

    if (!finalName) { alert(t('checkout.errName')); return; }
    if (!finalPhone) { alert(t('checkout.errPhone')); return; }
    if (!recipientCity) { alert(t('checkout.errCity')); return; }
    if (!recipientAddress.trim()) { alert(t('checkout.errAddress')); return; }

    const item = cart[0];
    const total = item.price * item.quantity;

    try {
      setLoading(true);
      setError(null);

      // 1. Проверяем баланс покупателя
      const { data: wallet, error: walletError } = await supabase
        .from('user_wallets')
        .select('balance')
        .eq('user_id', user.id)
        .single();

      if (walletError) throw walletError;
      if (wallet.balance < total) {
        setError(t('checkout.errBalance', { total, balance: wallet.balance }));
        setLoading(false);
        return;
      }

      // 2. Вызываем create_order
      const { data: orderResult, error: orderError } = await supabase
        .rpc('create_order', {
          p_buyer_id: user.id,
          p_shop_id: item.shop_id,
          p_amount: total
        });

      if (orderError) throw orderError;
      if (!orderResult?.success) {
        setError(t('common.error') + ': ' + orderResult?.error);
        setLoading(false);
        return;
      }

      const orderId = orderResult.order_id;

      // 3. Создаём позицию заказа
      const { error: itemsError } = await supabase
        .from('order_items')
        .insert({
          order_id: orderId,
          product_id: item.id,
          quantity: item.quantity,
          price: item.price
        });

      if (itemsError) {
        await supabase.rpc('refund_order_payment', { p_order_id: orderId });
        throw itemsError;
      }

      // 4. Обновляем данные получателя
      const { error: updateError } = await supabase
        .from('orders')
        .update({
          receiver_name: finalName,
          receiver_phone: finalPhone,
          delivery_city: recipientCity,
          delivery_address: recipientAddress.trim(),
          delivery_longitude: deliveryCoordinates?.lon || null,
          delivery_latitude: deliveryCoordinates?.lat || null,
          delivery_date: deliveryDate || null,
          gift_message: giftMessage.trim() || null
        })
        .eq('id', orderId);

      if (updateError) throw updateError;

      // 5. Очищаем корзину
      localStorage.removeItem('cart');
      setCart([]);

      alert(t('checkout.successAlert', { total, balance: orderResult.new_buyer_balance }));
      navigate('/my-orders');
    } catch (err) {
      console.error('❌ Xatolik:', err);
      setError(t('common.error') + `: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#f8f9fa', borderRadius: '8px', margin: '20px' }}>
        <h2 style={{ color: '#6c757d', marginBottom: '15px' }}>{t('checkout.emptyTitle')}</h2>
        <p style={{ color: '#6c757d', marginBottom: '25px' }}>{t('checkout.emptySubtitle')}</p>
        <button
          onClick={() => navigate('/catalog')}
          style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' }}
        >
          {t('checkout.toCatalog')}
        </button>
      </div>
    );
  }

  const isSubmitDisabled = loading || !agreedToOffer;

  return (
    <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '10px', color: '#333', textAlign: 'center' }}>{t('checkout.title')}</h1>
      <p style={{ textAlign: 'center', color: '#666', marginBottom: '30px' }}>{t('checkout.subtitle')}</p>

      <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '8px', marginBottom: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
        <h2 style={{ fontSize: '1.3rem', marginBottom: '15px', borderBottom: '2px solid #e91e63', paddingBottom: '10px' }}>{t('checkout.productsHeader')}</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ backgroundColor: '#f8f9fa' }}>
              <th style={{ padding: '10px', textAlign: 'left' }}>{t('checkout.product')}</th>
              <th style={{ padding: '10px', textAlign: 'center' }}>{t('checkout.price')}</th>
              <th style={{ padding: '10px', textAlign: 'center' }}>{t('checkout.quantity')}</th>
              <th style={{ padding: '10px', textAlign: 'center' }}>{t('checkout.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {cart.map(item => (
              <tr key={item.id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '10px' }}>
                  {item.image_url && (
                    <img src={item.image_url} alt={item.name_ru || item.name} style={{ width: '60px', height: '60px', objectFit: 'cover', borderRadius: '4px', marginRight: '10px', verticalAlign: 'middle' }} />
                  )}
                  <span style={{ fontWeight: '500' }}>{item.name_ru || item.name}</span>
                </td>
                <td style={{ padding: '10px', textAlign: 'center' }}>{item.price} UZS</td>
                <td style={{ padding: '10px', textAlign: 'center' }}>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '5px' }}>
                    <button onClick={() => handleQuantityChange(item.id, -1)} style={{ width: '25px', height: '25px', backgroundColor: '#f0f0f0', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>-</button>
                    <span style={{ width: '30px', textAlign: 'center' }}>{item.quantity}</span>
                    <button onClick={() => handleQuantityChange(item.id, 1)} style={{ width: '25px', height: '25px', backgroundColor: '#f0f0f0', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>+</button>
                  </div>
                </td>
                <td style={{ padding: '10px', textAlign: 'center' }}>
                  <button onClick={() => handleRemove(item.id)} style={{ backgroundColor: '#ffebee', color: '#e53935', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>{t('checkout.delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '8px', marginBottom: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
        <h2 style={{ fontSize: '1.3rem', marginBottom: '15px', borderBottom: '2px solid #e91e63', paddingBottom: '10px' }}>{t('checkout.receiverTitle')}</h2>
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('checkout.receiverName')}</label>
          <input type="text" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder={t('checkout.receiverNamePlaceholder')} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box' }} />
        </div>
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('checkout.receiverPhone')}</label>
          <input type="tel" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} placeholder={t('checkout.receiverPhonePlaceholder')} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box' }} />
        </div>
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('checkout.deliveryCity')}</label>
          <select value={recipientCity} onChange={(e) => setRecipientCity(e.target.value)} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box', backgroundColor: '#fff' }}>
            {cities.map(city => (<option key={city} value={city}>{city}</option>))}
          </select>
        </div>
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('checkout.deliveryAddress')}</label>
          <AddressAutocomplete onSelect={handleAddressSelect} placeholder={t('checkout.addressPlaceholder')} initialValue={recipientAddress} />
          {deliveryCoordinates && deliveryCoordinates.lat != null && deliveryCoordinates.lon != null && (
            <div style={{ fontSize: '0.85rem', color: '#4caf50', marginTop: '5px' }}>
              {t('checkout.coordinates')} {Number(deliveryCoordinates.lat).toFixed(6)}, {Number(deliveryCoordinates.lon).toFixed(6)}
            </div>
          )}
        </div>
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('checkout.deliveryDate')}</label>
          <input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} min={new Date().toISOString().split('T')[0]} style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box' }} />
        </div>
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('checkout.giftMessage')}</label>
          <textarea value={giftMessage} onChange={(e) => setGiftMessage(e.target.value)} placeholder={t('checkout.giftPlaceholder')} rows="3" style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem', boxSizing: 'border-box', resize: 'vertical' }} />
        </div>
      </div>

      <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '8px', marginBottom: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)', textAlign: 'center' }}>
        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#e91e63', marginBottom: '20px' }}>{t('checkout.total', { total: calculateTotal() })}</div>
        
        {/* Чекбокс согласия с Публичной офертой */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', gap: '10px', marginBottom: '20px', textAlign: 'left', backgroundColor: '#f8f9fa', padding: '12px', borderRadius: '8px' }}>
          <input
            id="offer-agreement"
            type="checkbox"
            checked={agreedToOffer}
            onChange={(e) => setAgreedToOffer(e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', cursor: 'pointer', accentColor: '#e91e63' }}
          />
          <label htmlFor="offer-agreement" style={{ fontSize: '0.95rem', color: '#444', cursor: 'pointer', lineHeight: '1.4' }}>
            Я ознакомлен и согласен с условиями{' '}
            <Link to="/offer" target="_blank" rel="noopener noreferrer" style={{ color: '#e91e63', textDecoration: 'underline', fontWeight: '500' }}>
              Публичной оферты
            </Link>
            , а также подтверждаю, что договор купли-продажи заключается напрямую с продавцом товара.
          </label>
        </div>

        {error && (
          <div style={{ backgroundColor: '#ffdddd', color: 'red', padding: '12px', borderRadius: '8px', marginBottom: '15px' }}>{error}</div>
        )}

        <button
          onClick={handleOrder}
          disabled={isSubmitDisabled}
          style={{
            backgroundColor: isSubmitDisabled ? '#ccc' : '#e91e63',
            color: 'white',
            border: 'none',
            padding: '15px 40px',
            borderRadius: '8px',
            cursor: isSubmitDisabled ? 'not-allowed' : 'pointer',
            fontSize: '1.1rem',
            fontWeight: '600',
            width: '100%',
            marginBottom: '10px',
            transition: 'background-color 0.2s'
          }}
        >
          {loading ? t('checkout.processing') : t('checkout.submitOrder')}
        </button>
        <button
          onClick={() => navigate(-1)}
          style={{ backgroundColor: '#666', color: 'white', border: 'none', padding: '12px 30px', borderRadius: '8px', cursor: 'pointer', fontSize: '1rem', width: '100%' }}
        >
          {t('checkout.back')}
        </button>
      </div>
    </div>
  );
}