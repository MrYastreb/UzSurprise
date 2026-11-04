// src/pages/FavoritesPage.jsx
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import ProductCard from '../components/ProductCard';

export default function FavoritesPage({ user }) {
  const { t } = useTranslation();
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchFavorites = async () => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const { data, error } = await supabase
          .from('favorites')
          .select(`
            id,
            products (
              id,
              name_ru,
              name_uz,
              description,
              price,
              image_url,
              shop_id
            )
          `)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (error) throw error;

        // Фильтруем данные, извлекая только объекты products
        const productsList = data ? data.map(item => item.products).filter(Boolean) : [];
        setFavorites(productsList);
      } catch (err) {
        console.error('Ошибка загрузки избранного:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchFavorites();
  }, [user]);

  if (!user) {
    return (
      <div style={{ padding: '50px', textAlign: 'center' }}>
        <h2>{t('favoritesPage.authRequired') || 'Авторизуйтесь, чтобы просмотреть избранное'}</h2>
      </div>
    );
  }

  if (loading) return <div style={{ padding: '50px', textAlign: 'center' }}>{t('common.loading')}</div>;
  if (error) return <div style={{ padding: '50px', textAlign: 'center', color: 'red' }}>{t('common.error')}: {error}</div>;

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
          {favorites.map(product => (
            <ProductCard key={product.id} product={product} user={user} />
          ))}
        </div>
      )}
    </div>
  );
}