// src/pages/FavoritesPage.jsx
import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { supabaseRestGet } from '../utils/supabaseClient';
import ProductCard from '../components/ProductCard';

export default function FavoritesPage({ user }) {
  const { t } = useTranslation();
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const currentUserId = user?.id || null;
  const hasLoadedOnceRef = useRef(false);

  const fetchFavorites = useCallback(
    async ({ showSpinner = true, isCancelled = () => false } = {}) => {
      if (!currentUserId) {
        if (!isCancelled()) {
          setFavorites([]);
          setError(null);
          setLoading(false);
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
          setError('Loading took too long');
        }
      }, 8000);

      try {
        const path =
          `/favorites?select=id,products(id,name_ru,name_uz,description,price,image_url,shop_id)` +
          `&user_id=eq.${encodeURIComponent(currentUserId)}&order=created_at.desc`;

        const data = await supabaseRestGet(path);
        if (isCancelled()) return;

        const productsList = Array.isArray(data)
          ? data.map((item) => item?.products).filter(Boolean)
          : [];

        setFavorites(productsList);
        setError(null);
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (isCancelled()) return;
        console.error('Ошибка загрузки избранного:', err);
        setError(err?.message || 'Failed to load favorites');
      } finally {
        clearTimeout(watchdogTimer);
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [currentUserId]
  );

  useEffect(() => {
    let cancelled = false;
    fetchFavorites({
      showSpinner: !hasLoadedOnceRef.current,
      isCancelled: () => cancelled
    });

    return () => {
      cancelled = true;
    };
  }, [fetchFavorites]);

  if (!user) {
    return (
      <div style={{ padding: '50px', textAlign: 'center' }}>
        <h2>{t('favoritesPage.authRequired') || 'Авторизуйтесь, чтобы просмотреть избранное'}</h2>
      </div>
    );
  }

  if (loading && favorites.length === 0) {
    return <div style={{ padding: '50px', textAlign: 'center' }}>{t('common.loading')}</div>;
  }

  if (error && favorites.length === 0) {
    return (
      <div style={{ padding: '50px', textAlign: 'center', color: 'red' }}>
        <div style={{ marginBottom: '15px' }}>
          {t('common.error')}: {error}
        </div>
        <button
          onClick={() => fetchFavorites({ showSpinner: true })}
          style={{
            padding: '10px 20px',
            backgroundColor: '#802c3d',
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer'
          }}
        >
          {t('shopsPage.retry') || 'Повторить'}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '20px', textAlign: 'center' }}>
        ❤️ {t('favoritesPage.title') || 'Избранные товары'}
      </h1>

      {favorites.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px', color: '#666' }}>
          <p>{t('favoritesPage.empty') || 'Список избранного пока пуст.'}</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
          {favorites.map((product) => (
            <ProductCard key={product.id} product={product} user={user} />
          ))}
        </div>
      )}
    </div>
  );
}