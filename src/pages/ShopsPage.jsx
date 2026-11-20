// src/pages/ShopsPage.jsx
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';

export default function ShopsPage({ user }) {
  const { t } = useTranslation();
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  // ✅ Функция загрузки с повторной попыткой
  const loadShops = async (retryCount = 0) => {
    try {
      setLoading(true);
      setError(null);

      // ✅ Увеличен таймаут с 3 до 15 секунд (для cold start Supabase FREE)
      const fetchPromise = supabase
        .from('shops')
        .select('id, name, description, address, phone, image_url, owner_id, created_at')
        .order('created_at', { ascending: false });

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Shops load timeout')), 15000)
      );

      const query = await Promise.race([fetchPromise, timeoutPromise]);
      const { data, error: queryError } = query;

      if (queryError) throw queryError;

      // Фильтруем магазины текущего пользователя, если он авторизован
      let filteredData = data || [];
      if (user?.id) {
        filteredData = filteredData.filter(shop => shop.owner_id !== user.id);
      }

      setShops(filteredData);
    } catch (err) {
      console.error('Ошибка загрузки магазинов:', err);
      
      // ✅ Автоматический повтор при таймауте (до 2 раз)
      if (err.message === 'Shops load timeout' && retryCount < 2) {
        console.warn(`Повторная попытка загрузки магазинов (${retryCount + 1}/2)...`);
        await new Promise(resolve => setTimeout(resolve, 2000)); // ждём 2 секунды
        return loadShops(retryCount + 1);
      }
      
      setError(err.message);
      setShops([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShops();
  }, [user]);

  // ✅ Экран загрузки
  if (loading) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        height: '300px',
        gap: '15px'
      }}>
        <div style={{
          border: '4px solid #f3f3f3',
          borderTop: '4px solid #802c3d',
          borderRadius: '50%',
          width: '40px',
          height: '40px',
          animation: 'spin 1s linear infinite'
        }}></div>
        <div style={{ color: '#666', fontSize: '0.95rem' }}>{t('common.loading')}</div>
        <style>
          {`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}
        </style>
      </div>
    );
  }

  // ✅ Экран ошибки с кнопкой повтора
  if (error) {
    return (
      <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
        <h1 style={{ fontSize: '2rem', marginBottom: '30px', textAlign: 'center', color: '#333' }}>
          {t('shopsPage.title')}
        </h1>
        <div style={{
          textAlign: 'center',
          padding: '40px',
          backgroundColor: '#fff3f3',
          borderRadius: '8px',
          border: '1px solid #ffcdd2',
          margin: '20px 0'
        }}>
          <h3 style={{ color: '#d32f2f', marginBottom: '15px' }}>
            ⚠️ {t('shopsPage.errorTitle') || 'Ошибка загрузки'}
          </h3>
          <p style={{ color: '#666', marginBottom: '25px' }}>
            {t('shopsPage.errorText') || 'Не удалось загрузить магазины. Проверьте интернет-соединение.'}
          </p>
          <button
            onClick={() => loadShops()}
            style={{
              padding: '12px 24px',
              backgroundColor: '#e91e63',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '1rem',
              fontWeight: '600'
            }}
          >
            🔄 {t('shopsPage.retry') || 'Повторить'}
          </button>
        </div>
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

              <div style={{ padding: '15px', backgroundColor: 'white' }}>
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