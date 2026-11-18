// src/pages/ShopsPage.jsx
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';

export default function ShopsPage({ user }) {
  const { t } = useTranslation();
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;

    const loadShops = async () => {
      try {
        setLoading(true);

        // Тайм-аут 3 секунды для защиты от зависания мобильной сети
        const fetchPromise = supabase
          .from('shops')
          .select('id, name, description, address, phone, image_url, owner_id, created_at')
          .order('created_at', { ascending: false });

        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Shops load timeout')), 3000)
        );

        let query = await Promise.race([fetchPromise, timeoutPromise]);
        let { data, error } = query;

        if (error) throw error;

        // Фильтруем магазины текущего пользователя, если он авторизован
        let filteredData = data || [];
        if (user?.id) {
          filteredData = filteredData.filter(shop => shop.owner_id !== user.id);
        }

        if (mounted) {
          setShops(filteredData);
        }
      } catch (err) {
        console.error('Ошибка загрузки магазинов:', err);
        if (mounted) setShops([]);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadShops();

    return () => {
      mounted = false;
    };
  }, [user]);

  if (loading) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center',
        height: '200px'
      }}>
        <div style={{ 
          border: '4px solid #f3f3f3', 
          borderTop: '4px solid #802c3d', 
          borderRadius: '50%', 
          width: '30px', 
          height: '30px', 
          animation: 'spin 1s linear infinite'
        }}></div>
        <style>
          {`
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
          `}
        </style>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '30px', textAlign: 'center', color: '#333' }}>
        {t('shopsPage.title')}
      </h1>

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
            {t('shopsPage.emptyTitle')}
          </h3>
          <p style={{ color: '#6c757d', marginBottom: '25px' }}>
            {user ? t('shopsPage.emptySubtitleUser') : t('shopsPage.emptySubtitleGuest')}
          </p>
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
              style={{
                border: '1px solid #eee',
                borderRadius: '8px',
                overflow: 'hidden',
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                transition: 'transform 0.2s',
                backgroundColor: 'white',
                cursor: 'pointer'
              }}
              onClick={() => navigate(`/shops/${shop.id}`)}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-5px)';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.1)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.05)';
              }}
            >
              <div style={{
                height: '200px',
                backgroundColor: '#f9f9f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden'
              }}>
                {shop.image_url ? (
                  <img 
                    src={shop.image_url} 
                    alt={shop.name}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '180px',
                      objectFit: 'contain',
                      borderRadius: '8px'
                    }} 
                  />
                ) : (
                  <div style={{ 
                    display: 'flex', 
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100%'
                  }}>
                    <svg 
                      xmlns="http://www.w3.org/2000/svg" 
                      width="48" 
                      height="48" 
                      viewBox="0 0 24 24" 
                      fill="none" 
                      stroke="#666" 
                      strokeWidth="2" 
                      strokeLinecap="round" 
                      strokeLinejoin="round"
                    >
                      <path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v12z"></path>
                      <polyline points="12 10 8 14 16 14"></polyline>
                    </svg>
                    <span style={{ color: '#666' }}>{t('shopsPage.noImage')}</span>
                  </div>
                )}
              </div>

              <div style={{
                padding: '15px',
                backgroundColor: 'white'
              }}>
                <h3 style={{
                  margin: '0 0 5px 0',
                  fontSize: '1.1rem',
                  fontWeight: '500',
                  color: '#333'
                }}>{shop.name}</h3>

                <p style={{
                  color: '#666',
                  fontSize: '0.9rem',
                  marginBottom: '10px',
                  minHeight: '40px',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden'
                }}>{shop.description || t('shopsPage.noDescription')}</p>

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '15px',
                  fontSize: '0.9rem',
                  color: '#666'
                }}>
                  <div>
                    <div style={{ fontSize: '0.8rem', color: '#999' }}>{t('shopsPage.addressLabel')}</div>
                    <div style={{ fontWeight: '500' }}>{shop.address || t('shopsPage.notSpecified')}</div>
                  </div>
                </div>

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: '10px',
                  borderTop: '1px solid #f0f0f0'
                }}>
                  <span style={{ fontSize: '0.85rem', color: '#999' }}>
                    {t('shopsPage.seller')}
                  </span>
                  <span style={{ 
                    color: '#802c3d',
                    fontWeight: '600',
                    fontSize: '0.9rem'
                  }}>
                    {t('shopsPage.goToShop')}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}