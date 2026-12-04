// src/components/ProductCard.jsx
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import ProductReviews from './ProductReviews';

const CARD_TIMEOUT_MS = 25000;

function withTimeout(promise, ms, timeoutMessage = 'Превышено время ожидания ответа сервера') {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(timeoutMessage)), ms);
    })
  ]);
}

function readLocalCart() {
  try {
    const raw = localStorage.getItem('cart');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCart(items) {
  try {
    localStorage.setItem('cart', JSON.stringify(items));
  } catch {
    // Игнорируем ошибку локального хранилища
  }
}

export default function ProductCard({ product, user, userShops, ownerShopIds, isSellerMode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [showReceiverForm, setShowReceiverForm] = useState(false);
  const [showReviewsModal, setShowReviewsModal] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [favLoading, setFavLoading] = useState(false);
  const [avgRating, setAvgRating] = useState(0);
  const [reviewsCount, setReviewsCount] = useState(0);

  const [receiverData, setReceiverData] = useState({
    name: '',
    phone: '',
    city: 'Ташкент',
    address: '',
    comment: ''
  });

  const isOwner = Boolean(
    user?.id && (
      (Array.isArray(userShops) && userShops.some(shop => shop.id === product.shop_id)) ||
      (ownerShopIds && (
        ownerShopIds instanceof Set
          ? ownerShopIds.has(product.shop_id)
          : Array.isArray(ownerShopIds) && ownerShopIds.includes(product.shop_id)
      )) ||
      product?.shops?.owner_id === user.id
    )
  );
  const showButtons = user && !isOwner && !isSellerMode;

  useEffect(() => {
    let cancelled = false;

    const checkFavoriteAndReviews = async () => {
      if (!product?.id) return;
      try {
        if (user?.id) {
          const { data: favData } = await withTimeout(
            supabase
              .from('favorites')
              .select('id')
              .eq('user_id', user.id)
              .eq('product_id', product.id)
              .maybeSingle(),
            CARD_TIMEOUT_MS
          );

          if (!cancelled && favData) setIsFavorite(true);
        }

        const { data: revData } = await withTimeout(
          supabase
            .from('reviews')
            .select('rating')
            .eq('product_id', product.id),
          CARD_TIMEOUT_MS
        );

        if (cancelled) return;

        if (revData && revData.length > 0) {
          const sum = revData.reduce((acc, item) => acc + item.rating, 0);
          setAvgRating((sum / revData.length).toFixed(1));
          setReviewsCount(revData.length);
        } else {
          setAvgRating(0);
          setReviewsCount(0);
        }
      } catch (err) {
        console.warn('Ошибка загрузки данных товара:', err);
      }
    };

    checkFavoriteAndReviews();

    return () => {
      cancelled = true;
    };
  }, [product.id, user?.id, showReviewsModal]);

  const toggleFavorite = async (e) => {
    e.stopPropagation();
    if (!user) {
      navigate('/login');
      return;
    }

    setFavLoading(true);
    try {
      if (isFavorite) {
        const { error: delError } = await withTimeout(
          supabase
            .from('favorites')
            .delete()
            .eq('user_id', user.id)
            .eq('product_id', product.id),
          CARD_TIMEOUT_MS
        );

        if (!delError) setIsFavorite(false);
      } else {
        const { error: insError } = await withTimeout(
          supabase
            .from('favorites')
            .insert({ user_id: user.id, product_id: product.id }),
          CARD_TIMEOUT_MS
        );

        if (!insError) setIsFavorite(true);
      }
    } catch (err) {
      console.error('Ошибка переключения избранного:', err);
    } finally {
      setFavLoading(false);
    }
  };

  const getProductName = () => {
    return product.name_ru || product.name_uz || product.name || 'Без названия';
  };

  const getProductDescription = () => {
    return product.description || product.description_ru || product.description_uz || t('productCard.noDescription');
  };

  const formatPrice = (price) => {
    return new Intl.NumberFormat('ru-UZ').format(price) + ' UZS';
  };

  const saveToLocalCart = () => {
    const cart = readLocalCart();
    const existingItem = cart.find(item => item.id === product.id);
    if (existingItem) {
      existingItem.quantity += 1;
    } else {
      cart.push({ ...product, quantity: 1 });
    }
    writeLocalCart(cart);
    return existingItem ? existingItem.quantity : 1;
  };

  const addToCart = async () => {
    if (isAddingToCart) return;
    if (isOwner) {
      setError('Нельзя добавить в корзину товар собственного магазина');
      return;
    }
    try {
      setIsAddingToCart(true);
      setError(null);

      // Сохраняем в локальную корзину сразу, чтобы товар не терялся при медленной сети
      const localQty = saveToLocalCart();

      if (user?.id) {
        try {
          const { data: existing, error: selectError } = await withTimeout(
            supabase
              .from('cart')
              .select('quantity')
              .eq('user_id', user.id)
              .eq('product_id', product.id)
              .maybeSingle(),
            CARD_TIMEOUT_MS
          );

          if (selectError) {
            throw selectError;
          }

          const nextQuantity = existing ? existing.quantity + 1 : localQty;

          const { error: upsertError } = await withTimeout(
            supabase
              .from('cart')
              .upsert(
                {
                  user_id: user.id,
                  product_id: product.id,
                  quantity: nextQuantity
                },
                { onConflict: 'user_id,product_id' }
              ),
            CARD_TIMEOUT_MS
          );

          if (upsertError) {
            throw upsertError;
          }
        } catch (dbErr) {
          // Товар уже сохранён в localStorage — не блокируем пользователя из-за таймаута БД
          console.warn('Корзина сохранена локально, синхронизация с БД затянулась:', dbErr);
        }
      }

      alert(t('productCard.addedToCart', { name: getProductName() }));
    } catch (err) {
      console.error('Error adding to cart:', err);
      setError((t('productCard.cartError') || 'Ошибка корзины: ') + (err?.message || 'ошибка сети'));
    } finally {
      setIsAddingToCart(false);
    }
  };

  const placeOrder = () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (isOwner) {
      setError('Нельзя оформить заказ на товар собственного магазина');
      return;
    }
    setError(null);
    setShowReceiverForm(true);
  };

  const openChat = () => {
    if (!user) {
      navigate('/login');
      return;
    }
    navigate(`/chat/${product.shop_id}`);
  };

  const handleDeleteProduct = async () => {
    if (!window.confirm(t('productCard.deleteConfirm') || 'Вы уверены, что хотите удалить этот товар?')) {
      return;
    }
    try {
      setError(null);
      const { error: deleteError } = await withTimeout(
        supabase
          .from('products')
          .delete()
          .eq('id', product.id),
        CARD_TIMEOUT_MS
      );

      if (deleteError) throw deleteError;
      window.location.reload();
    } catch (err) {
      console.error('Error deleting product:', err);
      setError('Не удалось удалить товар: ' + err.message);
    }
  };

  const handleReceiverSubmit = async (e) => {
    e.preventDefault();
    if (isPlacingOrder) return;
    if (isOwner) {
      setError('Нельзя оформить заказ на товар собственного магазина');
      return;
    }
    if (!receiverData.name || !receiverData.phone) {
      alert(t('productCard.fillReceiver'));
      return;
    }
    try {
      setIsPlacingOrder(true);
      setError(null);
      const totalAmount = Number(product.price) || 0;

      const { data: orderResult, error: orderError } = await withTimeout(
        supabase.rpc('create_order', {
          p_buyer_id: user.id,
          p_shop_id: product.shop_id,
          p_amount: totalAmount,
          p_receiver_name: receiverData.name,
          p_receiver_phone: receiverData.phone,
          p_delivery_city: receiverData.city,
          p_delivery_address: receiverData.address,
          p_delivery_longitude: null,
          p_delivery_latitude: null,
          p_delivery_date: null,
          p_gift_message: receiverData.comment
        }),
        CARD_TIMEOUT_MS
      );

      if (orderError) throw orderError;
      if (!orderResult?.success) {
        alert(t('productCard.orderError') + (orderResult?.error || 'Не удалось создать заказ'));
        return;
      }
      const orderId = orderResult.order_id;
      const { error: itemsError } = await withTimeout(
        supabase
          .from('order_items')
          .insert({
            order_id: orderId,
            product_id: product.id,
            quantity: 1,
            price: product.price
          }),
        CARD_TIMEOUT_MS
      );
      if (itemsError) {
        await withTimeout(
          supabase.rpc('refund_order_payment', { p_order_id: orderId }),
          CARD_TIMEOUT_MS
        );
        throw itemsError;
      }
      alert(
        t('productCard.orderSuccess', {
          name: getProductName(),
          price: formatPrice(totalAmount),
          balance: orderResult.new_buyer_balance,
          receiver: receiverData.name,
          phone: receiverData.phone
        })
      );
      setShowReceiverForm(false);
      setReceiverData({ name: '', phone: '', city: 'Ташкент', address: '', comment: '' });
      navigate('/my-orders');
    } catch (err) {
      console.error('Error placing order:', err);
      setError(t('productCard.orderPlaceError') + err.message);
    } finally {
      setIsPlacingOrder(false);
    }
  };

  return (
    <>
      <div style={{
        border: '1px solid #eee',
        borderRadius: '8px',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
        transition: 'transform 0.2s',
        backgroundColor: 'white',
        position: 'relative'
      }}>
        {/* Кнопка Избранное */}
        <button
          onClick={toggleFavorite}
          disabled={favLoading}
          title="Избранное"
          style={{
            position: 'absolute',
            top: '10px',
            right: '10px',
            background: 'rgba(255, 255, 255, 0.9)',
            border: 'none',
            borderRadius: '50%',
            width: '36px',
            height: '36px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            zIndex: 2,
            boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
            fontSize: '18px'
          }}
        >
          {isFavorite ? '❤️' : '🤍'}
        </button>

        <div style={{
          height: '200px',
          backgroundColor: '#f9f9f9',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={getProductName()}
              style={{ maxWidth: '100%', maxHeight: '180px', objectFit: 'contain' }}
              onError={(e) => {
                e.target.src = '/placeholder.png';
                e.target.alt = t('productCard.noImage');
              }}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
              <span style={{ fontSize: '3rem' }}>🌸</span>
              <span style={{ color: '#666' }}>{t('productCard.noImage')}</span>
            </div>
          )}
        </div>
        <div style={{ padding: '15px' }}>
          <h3 style={{ margin: '0 0 5px 0', fontSize: '1.1rem', fontWeight: '500', color: '#333' }}>
            {getProductName()}
          </h3>
          
          {/* Рейтинг и отзывы с мультиязычной поддержкой */}
          <div 
            onClick={() => setShowReviewsModal(true)}
            style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '8px', cursor: 'pointer', fontSize: '0.85rem' }}
          >
            {reviewsCount > 0 ? (
              <>
                <span style={{ color: '#ffb300' }}>⭐ {avgRating}</span>
                <span style={{ color: '#666' }}>({reviewsCount} {t('productCard.reviewsCount')})</span>
              </>
            ) : (
              <span style={{ color: '#888', fontStyle: 'italic' }}>{t('productCard.noReviews')}</span>
            )}
          </div>

          <p style={{ color: '#666', fontSize: '0.9rem', marginBottom: '10px', minHeight: '40px' }}>
            {getProductDescription()}
          </p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
            <div style={{ fontWeight: 'bold', color: '#802c3d', fontSize: '1.1rem' }}>
              {formatPrice(product.price)}
            </div>
          </div>
          {isOwner ? (
            <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
              <button
                onClick={() => navigate(`/edit-product/${product.id}`)}
                style={{ backgroundColor: '#f0f0f0', color: '#333', border: 'none', padding: '6px 10px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.9rem' }}
              >
                {t('productCard.edit')}
              </button>
              <button
                onClick={handleDeleteProduct}
                style={{ backgroundColor: '#ffebee', color: '#e53935', border: 'none', padding: '6px 10px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.9rem' }}
              >
                {t('productCard.delete')}
              </button>
            </div>
          ) : showButtons ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '10px' }}>
              <button
                onClick={addToCart}
                disabled={isAddingToCart}
                style={{
                  width: '100%',
                  backgroundColor: isAddingToCart ? '#ccc' : '#555',
                  color: 'white',
                  border: 'none',
                  padding: '8px 5px',
                  borderRadius: '4px',
                  cursor: isAddingToCart ? 'not-allowed' : 'pointer',
                  fontSize: '0.85rem'
                }}
              >
                {isAddingToCart ? '...' : t('productCard.addToCart')}
              </button>
              <button
                onClick={placeOrder}
                disabled={isPlacingOrder}
                style={{
                  width: '100%',
                  backgroundColor: isPlacingOrder ? '#ccc' : '#802c3d',
                  color: 'white',
                  border: 'none',
                  padding: '8px 5px',
                  borderRadius: '4px',
                  cursor: isPlacingOrder ? 'not-allowed' : 'pointer',
                  fontSize: '0.85rem'
                }}
              >
                {isPlacingOrder ? '...' : t('productCard.order')}
              </button>
              <button
                onClick={openChat}
                style={{
                  width: '100%',
                  backgroundColor: '#2196f3',
                  color: 'white',
                  border: 'none',
                  padding: '8px 5px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '0.85rem'
                }}
              >
                {t('productCard.chat')}
              </button>
            </div>
          ) : (
            <div style={{
              width: '100%',
              padding: '8px 10px',
              borderRadius: '4px',
              backgroundColor: '#f0f0f0',
              textAlign: 'center',
              fontSize: '0.9rem',
              marginTop: '10px',
              color: '#666'
            }}>
              {isSellerMode ? t('productCard.sellerMode') : user ? t('productCard.owner') : t('productCard.loginToOrder')}
            </div>
          )}
          {error && (
            <div style={{ color: 'red', fontSize: '0.8rem', marginTop: '5px' }}>{error}</div>
          )}
        </div>
      </div>

      {/* Модальное окно для отзывов */}
      {showReviewsModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: 'white',
            padding: '25px',
            borderRadius: '12px',
            maxWidth: '550px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
            position: 'relative'
          }}>
            <ProductReviews productId={product.id} onClose={() => setShowReviewsModal(false)} />
          </div>
        </div>
      )}

      {/* Модальное окно оформления заказа */}
      {showReceiverForm && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: 'white',
            padding: '25px',
            borderRadius: '12px',
            maxWidth: '500px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            boxShadow: '0 4px 20px rgba(0,0,0,0.3)'
          }}>
            <h2 style={{ marginBottom: '20px', color: '#333', fontSize: '1.5rem' }}>
              {t('productCard.receiverTitle')}
            </h2>
            <form onSubmit={handleReceiverSubmit}>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
                  {t('productCard.receiverName')}
                </label>
                <input
                  type="text"
                  value={receiverData.name}
                  onChange={(e) => setReceiverData({...receiverData, name: e.target.value})}
                  placeholder={t('productCard.receiverNamePlaceholder')}
                  style={{
                    width: '100%',
                    padding: '10px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '1rem',
                    boxSizing: 'border-box'
                  }}
                  required
                />
              </div>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
                  {t('productCard.receiverPhone')}
                </label>
                <input
                  type="tel"
                  value={receiverData.phone}
                  onChange={(e) => setReceiverData({...receiverData, phone: e.target.value})}
                  placeholder={t('productCard.receiverPhonePlaceholder')}
                  style={{
                    width: '100%',
                    padding: '10px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '1rem',
                    boxSizing: 'border-box'
                  }}
                  required
                />
              </div>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
                  {t('productCard.deliveryCity')}
                </label>
                <select
                  value={receiverData.city}
                  onChange={(e) => setReceiverData({...receiverData, city: e.target.value})}
                  style={{
                    width: '100%',
                    padding: '10px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '1rem',
                    boxSizing: 'border-box'
                  }}
                >
                  <option value="Ташкент">{t('productCard.cityTashkent')}</option>
                  <option value="Самарканд">{t('productCard.citySamarkand')}</option>
                  <option value="Бухара">{t('productCard.cityBukhara')}</option>
                  <option value="Хива">{t('productCard.cityKhiva')}</option>
                  <option value="Другой">{t('productCard.cityOther')}</option>
                </select>
              </div>
              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
                  {t('productCard.deliveryAddress')}
                </label>
                <textarea
                  value={receiverData.address}
                  onChange={(e) => setReceiverData({...receiverData, address: e.target.value})}
                  placeholder={t('productCard.addressPlaceholder')}
                  rows="3"
                  style={{
                    width: '100%',
                    padding: '10px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '1rem',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
                  {t('productCard.comment')}
                </label>
                <textarea
                  value={receiverData.comment}
                  onChange={(e) => setReceiverData({...receiverData, comment: e.target.value})}
                  placeholder={t('productCard.commentPlaceholder')}
                  rows="2"
                  style={{
                    width: '100%',
                    padding: '10px',
                    border: '1px solid #ddd',
                    borderRadius: '6px',
                    fontSize: '1rem',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowReceiverForm(false);
                    setReceiverData({ name: '', phone: '', city: 'Ташкент', address: '', comment: '' });
                  }}
                  style={{
                    flex: 1,
                    padding: '12px',
                    backgroundColor: '#6c757d',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '1rem'
                  }}
                >
                  {t('productCard.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isPlacingOrder}
                  style={{
                    flex: 1,
                    padding: '12px',
                    backgroundColor: isPlacingOrder ? '#ccc' : '#802c3d',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: isPlacingOrder ? 'not-allowed' : 'pointer',
                    fontSize: '1rem'
                  }}
                >
                  {isPlacingOrder ? t('productCard.processing') : t('productCard.confirmOrder')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}