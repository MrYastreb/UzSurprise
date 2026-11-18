// src/pages/ShopPage.jsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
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

  const isOwner = user && shop && shop.owner_id === user.id;

  useEffect(() => {
    let mounted = true;
    const fetchShopData = async () => {
      try {
        if (mounted) {
          setLoading(true);
          setError(null);
        }

        const { data: shopData, error: shopError } = await supabase
          .from('shops')
          .select('*')
          .eq('id', id)
          .single();

        if (shopError) throw shopError;

        const { data: productsData, error: productsError } = await supabase
          .from('products')
          .select(`
            *,
            categories (
              id,
              name_ru,
              name_uz
            )
          `)
          .eq('shop_id', id)
          .order('created_at', { ascending: false });

        if (productsError) throw productsError;

        const { data: categoriesData } = await supabase
          .from('categories')
          .select('*')
          .order('name_ru');

        if (mounted) {
          setShop(shopData);
          setProducts(productsData || []);
          setCategories(categoriesData || []);
        }
      } catch (err) {
        console.error('Ошибка загрузки данных магазина:', err);
        if (mounted) setError(err.message);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    if (id) fetchShopData();
    return () => { mounted = false; };
  }, [id]);

  const handleDeleteProduct = async (productId) => {
    if (window.confirm(t('shopPage.confirmDelete'))) {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', productId);

      if (!error) {
        setProducts(prevProducts => prevProducts.filter(p => p.id !== productId));
      } else {
        console.error('Ошибка удаления:', error);
        alert(t('shopPage.deleteError'));
      }
    }
  };

  if (loading) return <div style={{ padding: '50px', textAlign: 'center' }}>{t('shopPage.loading')}</div>;
  if (error) return <div style={{ padding: '50px', textAlign: 'center', color: 'red' }}>{t('shopPage.error')}{error}</div>;
  if (!shop) return <div style={{ padding: '50px', textAlign: 'center' }}>{t('shopPage.shopNotFound')}</div>;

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
          {products.map(product => (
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
                        onClick={() => handleDeletePluginProduct(product.id)}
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