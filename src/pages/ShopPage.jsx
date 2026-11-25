// src/pages/ShopPage.jsx
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase, supabaseRestGet } from '../utils/supabaseClient';
import ProductCard from '../components/ProductCard';

export default function ShopPage({ user }) {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();

  const [shop, setShop] = useState(null);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const currentUserId = user?.id || null;
  const isOwner = Boolean(currentUserId && shop && shop.owner_id === currentUserId);
  const hasLoadedOnceRef = useRef(false);

  const fetchShopData = useCallback(
    async ({ showSpinner = true, isCancelled = () => false } = {}) => {
      if (!id) return;

      if (showSpinner) {
        setLoading(true);
      }
      setError(null);

      const watchdogTimer = setTimeout(() => {
        if (!isCancelled()) {
          setLoading(false);
          setError('Loading took too long');
        }
      }, 8000);

      try {
        const encodedId = encodeURIComponent(id);
        const [shopRows, productsData, categoriesData] = await Promise.all([
          supabaseRestGet(`/shops?select=*&id=eq.${encodedId}&limit=1`),
          supabaseRestGet(
            `/products?select=*,categories(id,name_ru,name_uz)&shop_id=eq.${encodedId}&order=created_at.desc`
          ),
          supabaseRestGet('/categories?select=*&order=name_ru.asc')
        ]);

        if (isCancelled()) return;

        const shopData = Array.isArray(shopRows) ? shopRows[0] || null : null;
        setShop(shopData);
        setProducts(Array.isArray(productsData) ? productsData : []);
        setCategories(Array.isArray(categoriesData) ? categoriesData : []);
        setError(null);
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (isCancelled()) return;
        console.error('Ошибка загрузки данных магазина:', err);
        setError(err?.message || 'Failed to load shop');
      } finally {
        clearTimeout(watchdogTimer);
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    hasLoadedOnceRef.current = false;
  }, [id]);

  useEffect(() => {
    if (!id) return;

    let cancelled = false;
    fetchShopData({
      showSpinner: !hasLoadedOnceRef.current,
      isCancelled: () => cancelled
    });

    return () => {
      cancelled = true;
    };
  }, [id, fetchShopData]);

  const handleDeleteProduct = async (productId) => {
    if (window.confirm(t('shopPage.confirmDelete'))) {
      const { error: deleteError } = await supabase
        .from('products')
        .delete()
        .eq('id', productId);

      if (!deleteError) {
        setProducts((prevProducts) => prevProducts.filter((p) => p.id !== productId));
      } else {
        console.error('Ошибка удаления:', deleteError);
        alert(t('shopPage.deleteError'));
      }
    }
  };

  if (loading && !shop && products.length === 0) {
    return <div style={{ padding: '50px', textAlign: 'center' }}>{t('shopPage.loading')}</div>;
  }

  if (error && !shop && products.length === 0) {
    return (
      <div style={{ padding: '50px', textAlign: 'center', color: 'red' }}>
        <div style={{ marginBottom: '15px' }}>
          {t('shopPage.error')}{error}
        </div>
        <button
          onClick={() => fetchShopData({ showSpinner: true })}
          style={{
            padding: '10px 20px',
            backgroundColor: '#802c3d',
            color: '#fff',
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

  if (!shop) {
    return <div style={{ padding: '50px', textAlign: 'center' }}>{t('shopPage.shopNotFound')}</div>;
  }

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ marginBottom: '30px', textAlign: 'center' }}>
        <h1 style={{ fontSize: '2.5rem', marginBottom: '10px', color: '#333' }}>{shop.name}</h1>
        <p style={{ color: '#666', fontSize: '1.1rem', maxWidth: '700px', margin: '0 auto 10px' }}>{shop.description}</p>
        <p style={{ color: '#888', marginBottom: '5px' }}>📍 {shop.address}</p>

        {/* Номер телефона продавца скрыт для защиты заказов внутри платформы */}

        {shop.open_time && shop.close_time && (
          <p style={{ color: '#4caf50', fontWeight: '500', fontSize: '0.95rem', marginTop: '5px' }}>
            🕒 {shop.open_time.slice(0, 5)} — {shop.close_time.slice(0, 5)}
          </p>
        )}

        {isOwner && (
          <button
            onClick={() => navigate(`/create-product/${shop.id}`)}
            style={{
              marginTop: '15px',
              backgroundColor: '#4caf50',
              color: 'white',
              border: 'none',
              padding: '12px 24px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: 'bold',
              fontSize: '1rem'
            }}
          >
            {t('shopPage.addProduct')}
          </button>
        )}
      </div>

      <h2 style={{ marginBottom: '20px', color: '#333' }}>{t('shopPage.productsCount', { count: products.length })}</h2>

      {products.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px', color: '#666' }}>
          {isOwner ? t('shopPage.ownerEmptyProducts') : t('shopPage.buyerEmptyProducts')}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
          {products.map((product) => (
            <div key={product.id} style={{ position: 'relative' }}>
              {isOwner ? (
                <div style={{ border: '1px solid #eee', borderRadius: '8px', overflow: 'hidden', background: '#fff', height: '100%', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ height: '200px', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f9f9f9' }}>
                    <img src={product.image_url} alt={product.name_ru} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  </div>

                  <div style={{ padding: '15px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <h3 style={{ margin: '0 0 5px 0', fontSize: '1.1rem' }}>{product.name_ru}</h3>
                    <p style={{ color: '#666', fontSize: '0.9rem', marginBottom: '10px', minHeight: '40px' }}>{product.description}</p>

                    {product.categories && (
                      <p style={{ fontSize: '0.85rem', color: '#999', marginBottom: '10px' }}>
                        {product.categories.name_ru}
                      </p>
                    )}

                    <p style={{ fontWeight: 'bold', fontSize: '1.2rem', color: '#802c3d', marginBottom: '15px' }}>
                      {product.price.toLocaleString()} UZS
                    </p>

                    <div style={{ display: 'flex', gap: '10px', marginTop: 'auto' }}>
                      <button
                        onClick={() => navigate(`/edit-product/${product.id}`)}
                        style={{ flex: 1, backgroundColor: '#2196f3', color: 'white', border: 'none', padding: '10px', borderRadius: '4px', cursor: 'pointer' }}
                      >
                        {t('shopPage.edit')}
                      </button>
                      <button
                        onClick={() => handleDeleteProduct(product.id)}
                        style={{ flex: 1, backgroundColor: '#e53935', color: 'white', border: 'none', padding: '10px', borderRadius: '4px', cursor: 'pointer' }}
                      >
                        {t('shopPage.delete')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <ProductCard product={product} user={user} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}