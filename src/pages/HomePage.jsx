// src/pages/HomePage.jsx
import { useState, useEffect } from 'react';
import { supabase } from '../utils/supabaseClient';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function HomePage({ user, isSellerMode }) {
  const { t } = useTranslation();
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;

    const fetchShops = async () => {
      try {
        if (!mounted) return;
        setLoading(true);
        setError(null);
        
        let query = supabase
          .from('shops')
          .select(`
            id,
            name,
            description,
            address,
            phone,
            image_url,
            owner_id,
            created_at
          `)
          .order('created_at', { ascending: false });
        
        if (user) {
          if (isSellerMode) {
            query = query.eq('owner_id', user.id);
          } else {
            query = query.neq('owner_id', user.id);
          }
        }
        
        const { data: shopsData, error: shopsError } = await query;
        
        if (shopsError) throw shopsError;
        if (mounted) setShops(shopsData || []);
      } catch (err) {
        console.error('Ошибка загрузки магазинов:', err);
        if (mounted) setError(`${t('homePage.error')}${err.message}`);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    
    fetchShops();
    
    return () => { mounted = false; };
  }, [user, isSellerMode, t]);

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
        <button onClick={() => window.location.reload()} style={{ marginTop: '10px', width: 'auto' }}>
          {t('homePage.retry')}
        </button>
      </div>
    );
  }
  
  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '20px', color: '#333', textAlign: 'center' }}>
        {isSellerMode ? t('homePage.sellerTitle') : t('homePage.allShopsTitle')}
      </h1>
      
      {isSellerMode && user && (
        <div style={{ marginBottom: '30px', display: 'flex', justifyContent: 'center' }}>
          <button
            onClick={() => navigate('/create-shop')}
            style={{
              backgroundColor: '#e91e63',
              color: 'white',
              border: 'none',
              padding: '10px 20px',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '1rem',
              width: 'auto'
            }}
          >
            {t('homePage.createShopBtn')}
          </button>
        </div>
      )}
      
      {shops.length === 0 ? (
        <div style={{
          textAlign: 'center',
          padding: '40px',
          backgroundColor: '#f8f9fa',
          borderRadius: '8px',
          border: '1px dashed #ddd',
          margin: '20px 0'
        }}>
          <h3 style={{ color: '#6c757d', marginBottom: '15px' }}>
            {isSellerMode ? t('homePage.noShopsSeller') : t('homePage.noShopsBuyer')}
          </h3>
          {isSellerMode && user && (
            <button
              onClick={() => navigate('/create-shop')}
              style={{
                backgroundColor: '#e91e63',
                color: 'white',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '4px',
                cursor: 'pointer',
                fontSize: '1rem',
                width: 'auto'
              }}
            >
              {t('homePage.createFirstShopBtn')}
            </button>
          )}
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: '25px',
          margin: '20px 0'
        }}>
          {shops.map(shop => (
            <div 
              key={shop.id} 
              className="card"
              style={{ cursor: 'pointer' }}
              onClick={() => navigate(`/shops/${shop.id}`)}
            >
              <div style={{ height: '200px', backgroundColor: '#f9f9f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {shop.image_url ? (
                  <img 
                    src={shop.image_url} 
                    alt={shop.name} 
                    style={{ maxWidth: '100%', maxHeight: '180px', borderRadius: '8px' }}
                    onError={(e) => {
                      e.target.src = '/placeholder-shop.png';
                      e.target.alt = t('homePage.noImage');
                    }}
                  />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#666' }}>
                    <span style={{ fontSize: '3rem' }}>🌸</span>
                    <span>{t('homePage.noImage')}</span>
                  </div>
                )}
              </div>
              
              <div className="card-content">
                <h3 style={{ margin: '0 0 5px 0', fontSize: '1.1rem', fontWeight: '500', color: '#333' }}>
                  {shop.name || 'Без названия'}
                </h3>
                <p style={{ color: '#666', fontSize: '0.9rem', marginBottom: '10px', minHeight: '40px' }}>
                  {shop.description || t('homePage.noDesc')}
                </p>
                <div style={{ color: '#666', fontSize: '0.9rem', marginBottom: '15px' }}>
                  📍 {shop.address || t('homePage.noAddress')}
                </div>
                
                <Link to={`/shops/${shop.id}`} style={{
                  width: '100%',
                  backgroundColor: '#e91e63',
                  color: 'white',
                  border: 'none',
                  padding: '8px 10px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  textAlign: 'center',
                  display: 'block',
                  textDecoration: 'none'
                }}>
                  {t('homePage.goToShop')}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}