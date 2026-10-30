// src/pages/ManageShopsPage.jsx
import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';

export default function ManageShopsPage({ user, activeShop, onShopSelect }) {
  const { t } = useTranslation();
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const MAX_SHOPS = 2;

  const fetchShops = useCallback(async () => {
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const { data, error: shopsError } = await supabase
        .from('shops')
        .select('*')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false });
      if (shopsError) throw shopsError;
      setShops(data || []);
    } catch (err) {
      console.error('Error fetching shops:', err);
      setError(`${t('common.error') || 'Xatolik'}: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [user, navigate, t]);

  useEffect(() => {
    fetchShops();
  }, [fetchShops]);

  const handleCreateNewShop = () => {
    if (shops.length >= MAX_SHOPS) {
      alert(t('myShopsPage.maxShopsAlert', { max: MAX_SHOPS }));
      return;
    }
    navigate('/create-shop');
  };

  const handleDeleteShop = async (shopId) => {
    if (!window.confirm(t('myShopsPage.confirmDelete'))) return;
    try {
      // Сначала удаляем связанные продукты и кошельки (если они есть)
      await supabase.from('products').delete().eq('shop_id', shopId);
      await supabase.from('shop_wallets').delete().eq('shop_id', shopId);

      // Удаляем сам магазин с проверкой успешности через .select()
      const { data, error: deleteError } = await supabase
        .from('shops')
        .delete()
        .eq('id', shopId)
        .select();

      if (deleteError) {
        throw deleteError;
      }

      setShops(prev => prev.filter(s => s.id !== shopId));
      alert(t('myShopsPage.deletedSuccess'));
      
      if (activeShop?.id === shopId && onShopSelect) {
        onShopSelect(null);
      }
    } catch (err) {
      console.error('Delete error:', err);
      alert(`${t('myShopsPage.deleteError')}: ${err.message}`);
    }
  };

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
        <br />
        <button onClick={() => fetchShops()} style={{ marginTop: '10px', padding: '8px 16px', cursor: 'pointer' }}>
          {t('myShopsPage.retry')}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '2.5rem', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1 style={{ fontSize: '2rem', color: '#333' }}>{t('myShopsPage.title')}</h1>
        {shops.length < MAX_SHOPS && (
          <button onClick={handleCreateNewShop} style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '8px', cursor: 'pointer', fontSize: '1rem', fontWeight: '500' }}>
            {t('myShopsPage.createShopBtn')}
          </button>
        )}
      </div>

      {shops.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 40px', backgroundColor: '#fff5f7', borderRadius: '12px', border: '2px dashed #e91e63', margin: '20px 0' }}>
          <div style={{ fontSize: '3rem', marginBottom: '20px' }}>🏪</div>
          <h3 style={{ color: '#333', marginBottom: '15px', fontSize: '1.3rem' }}>{t('myShopsPage.emptyTitle')}</h3>
          <p style={{ color: '#666', marginBottom: '25px', fontSize: '1.1rem' }}>{t('myShopsPage.emptySubtitle')}</p>
          <button onClick={handleCreateNewShop} style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '12px 30px', borderRadius: '8px', cursor: 'pointer', fontSize: '1.1rem', fontWeight: '600' }}>
            {t('myShopsPage.createShopBtn')}
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '25px', margin: '20px 0' }}>
          {shops.map(shop => (
            <div key={shop.id} style={{ border: `2px solid ${activeShop?.id === shop.id ? '#e91e63' : '#eee'}`, borderRadius: '12px', overflow: 'hidden', boxShadow: activeShop?.id === shop.id ? '0 4px 12px rgba(233, 30, 99, 0.2)' : '0 2px 8px rgba(0,0,0,0.05)', backgroundColor: 'white' }}>
              <div style={{ height: '180px', backgroundColor: '#f9f9f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {shop.image_url ? (
                  <img src={shop.image_url} alt={shop.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                ) : (
                  <div style={{ textAlign: 'center', color: '#999' }}>
                    <div style={{ fontSize: '3rem' }}>🌸</div>
                    <span>{t('myShopsPage.noImage')}</span>
                  </div>
                )}
              </div>
              <div style={{ padding: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#333' }}>{shop.name}</h3>
                  {activeShop?.id === shop.id && (
                    <span style={{ backgroundColor: '#4caf50', color: 'white', padding: '3px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: '600' }}>{t('myShopsPage.active')}</span>
                  )}
                </div>
                <p style={{ color: '#666', fontSize: '0.95rem', marginBottom: '15px', minHeight: '40px' }}>{shop.description || t('myShopsPage.noDescription')}</p>
                <div style={{ fontSize: '0.9rem', color: '#666', marginBottom: '20px' }}>
                  <div>📍 {shop.address || t('myShopsPage.addressNotSpecified')}</div>
                  <div>📞 {shop.phone || t('myShopsPage.phoneNotSpecified')}</div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button onClick={() => { if (onShopSelect) onShopSelect(shop); }} style={{ backgroundColor: activeShop?.id === shop.id ? '#ccc' : '#4caf50', color: 'white', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.9rem', flex: 1 }} disabled={activeShop?.id === shop.id}>
                    {activeShop?.id === shop.id ? `✓ ${t('myShopsPage.active')}` : t('myShopsPage.select')}
                  </button>
                  <button onClick={() => navigate(`/edit-shop/${shop.id}`)} style={{ backgroundColor: '#2196f3', color: 'white', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.9rem', flex: 1 }}>✏️ {t('myShopsPage.edit')}</button>
                  <button onClick={() => navigate(`/shops/${shop.id}`)} style={{ backgroundColor: '#9c27b0', color: 'white', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.9rem' }}>👁️</button>
                  <button onClick={() => handleDeleteShop(shop.id)} style={{ backgroundColor: '#ffebee', color: '#e53935', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.9rem' }}>🗑️</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {shops.length >= MAX_SHOPS && (
        <div style={{ textAlign: 'center', padding: '20px', backgroundColor: '#fff8e1', borderRadius: '8px', border: '1px solid #ffecb3', marginTop: '20px' }}>
          <p style={{ color: '#5d4037', margin: 0 }}>⚠️ {t('myShopsPage.maxShopsText', { max: MAX_SHOPS })}</p>
        </div>
      )}
    </div>
  );
}