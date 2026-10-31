// src/pages/Catalog.jsx
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import ProductCard from '../components/ProductCard';

// Словарь переводов для категорий с точной орфографией (üçün, ş, ç, ğ)
const CATEGORY_TRANSLATIONS = {
  'Для детей': { uz: 'Bolalar üçün', en: 'For kids' },
  'Подарки': { uz: 'Sovğalar', en: 'Gifts' },
  'Цветы': { uz: 'Gullar', en: 'Flowers' }
};

export default function Catalog({ user }) {
  const { t, i18n } = useTranslation();
  const [products, setProducts] = useState([]);
  const [shops, setShops] = useState([]);
  const [categories, setCategories] = useState([]);
  
  // Фильтры и поиск
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest'); // newest, price_asc, price_desc, popularity
  const [selectedShop, setSelectedShop] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Вспомогательная функция для локализации названия категории (с приоритетом словаря)
  const getCategoryName = (cat) => {
    const currentLang = i18n.language;
    if (currentLang === 'uz') {
      return CATEGORY_TRANSLATIONS[cat.name_ru]?.uz || cat.name_uz || cat.name_ru;
    }
    if (currentLang === 'en') {
      return CATEGORY_TRANSLATIONS[cat.name_ru]?.en || cat.name_en || cat.name_ru;
    }
    return cat.name_ru;
  };

  // 1. Загрузка справочников (категории и магазины для фильтров) с защитой тайм-аутом
  useEffect(() => {
    let mounted = true;
    const fetchReferences = async () => {
      try {
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('References timeout')), 3000)
        );

        const catsPromise = supabase.from('categories').select('*').order('name_ru');
        const shopsPromise = supabase.from('shops').select('id, name, city').order('name');

        const [catsRes, shopsRes] = await Promise.race([
          Promise.all([catsPromise, shopsPromise]),
          timeoutPromise.then(() => [{}, {}])
        ]);

        if (mounted) {
          setCategories(catsRes.data || []);
          setShops(shopsRes.data || []);
        }
      } catch (err) {
        console.warn('Ошибка или таймаут загрузки справочников:', err);
      }
    };
    fetchReferences();
    return () => { mounted = false; };
  }, []);

  // 2. Загрузка товаров из базы с защитой тайм-аутом для мобильных сетей
  useEffect(() => {
    let mounted = true;
    const fetchProducts = async () => {
      try {
        if (mounted) {
          setLoading(true);
          setError(null);
        }

        let query = supabase
          .from('products')
          .select(`
            *,
            shops!inner (
              id, name, city, owner_id, address, phone, image_url
            )
          `)
          .order('created_at', { ascending: false });

        if (selectedCategory) {
          query = query.eq('category_id', selectedCategory);
        }

        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Products timeout')), 3000)
        );

        const res = await Promise.race([query, timeoutPromise]);
        const { data: productsData, error: productsError } = res;
        
        if (productsError) throw productsError;

        // Исключаем товары текущего продавца (если пользователь авторизован)
        const filtered = user ? (productsData || []).filter(p => p.shops.owner_id !== user.id) : (productsData || []);
        
        if (mounted) {
          setProducts(filtered);
        }
      } catch (err) {
        console.warn('Ошибка или таймаут загрузки товаров:', err);
        if (mounted) {
          setProducts([]);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchProducts();
    return () => { mounted = false; };
  }, [selectedCategory, user]);

  // 3. ✅ ФИЛЬТРАЦИЯ И СОРТИРОВКА (Оптимизировано через useMemo)
  const filteredAndSortedProducts = useMemo(() => {
    let result = [...products];

    // Поиск
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(p =>
        (p.name_ru && p.name_ru.toLowerCase().includes(q)) ||
        (p.name_uz && p.name_uz.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
      );
    }

    // Фильтр по магазину
    if (selectedShop) {
      result = result.filter(p => p.shops.id === selectedShop);
    }

    // Фильтр по городу
    if (selectedCity) {
      result = result.filter(p => p.shops.city?.toLowerCase() === selectedCity.toLowerCase());
    }

    // Фильтр по цене
    if (minPrice && !isNaN(parseFloat(minPrice))) {
      result = result.filter(p => p.price >= parseFloat(minPrice));
    }
    if (maxPrice && !isNaN(parseFloat(maxPrice))) {
      result = result.filter(p => p.price <= parseFloat(maxPrice));
    }

    // Сортировка
    if (sortBy === 'price_asc') {
      result.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      result.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'popularity') {
      // 🔥 Сортировка по количеству продаж
      result.sort((a, b) => (b.sales_count || 0) - (a.sales_count || 0));
    } else {
      // По умолчанию: новые
      result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    return result;
  }, [products, searchQuery, selectedShop, selectedCity, minPrice, maxPrice, sortBy]);

  // Уникальные города для фильтра
  const uniqueCities = useMemo(() => {
    const cities = new Set(shops.map(shop => shop.city).filter(Boolean));
    return Array.from(cities).sort();
  }, [shops]);

  // Сброс фильтров
  const resetFilters = () => {
    setSearchQuery('');
    setSelectedShop('');
    setSelectedCity('');
    setMinPrice('');
    setMaxPrice('');
    setSortBy('newest');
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
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '20px', color: '#333', textAlign: 'center' }}>{t('catalog.title')}</h1>

      {/* 🔍 ПОИСК И СОРТИРОВКА */}
      <div style={{ display: 'flex', gap: '15px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <input
          type="text"
          placeholder={t('catalog.searchPlaceholder')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ flex: 2, minWidth: '200px', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '8px', fontSize: '1rem', outline: 'none' }}
        />
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          style={{ flex: 1, minWidth: '150px', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '8px', fontSize: '1rem', backgroundColor: '#fff', cursor: 'pointer' }}
        >
          <option value="newest">{t('catalog.newest')}</option>
          <option value="popularity">{t('catalog.popularity')}</option>
          <option value="price_asc">{t('catalog.priceAsc')}</option>
          <option value="price_desc">{t('catalog.priceDesc')}</option>
        </select>
      </div>

      {/* 🔧 РАСШИРЕННЫЕ ФИЛЬТРЫ */}
      <div style={{ backgroundColor: '#f9f9f9', padding: '20px', borderRadius: '12px', marginBottom: '20px', border: '1px solid #eee' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#333' }}>{t('catalog.filters')}</h3>
          <button onClick={resetFilters} style={{ backgroundColor: '#f44336', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '500' }}>{t('catalog.reset')}</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', fontSize: '0.9rem', color: '#666' }}>🏙️ {t('catalog.city')}</label>
            <select value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)} style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: '6px', fontSize: '0.95rem' }}>
              <option value="">{t('catalog.allCities')}</option>
              {uniqueCities.map(city => <option key={city} value={city}>{city}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', fontSize: '0.9rem', color: '#666' }}>🏪 {t('catalog.shop')}</label>
            <select value={selectedShop} onChange={(e) => setSelectedShop(e.target.value)} style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: '6px', fontSize: '0.95rem' }}>
              <option value="">{t('catalog.allShops')}</option>
              {shops.map(shop => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', fontSize: '0.9rem', color: '#666' }}>💵 {t('catalog.priceFrom')}</label>
            <input type="number" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder={t('catalog.min')} min="0" step="100" style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: '6px' }} />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', fontSize: '0.9rem', color: '#666' }}>💵 {t('catalog.priceTo')}</label>
            <input type="number" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder={t('catalog.max')} min="0" step="100" style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: '6px' }} />
          </div>
        </div>
      </div>

      {/* 📂 КАТЕГОРИИ */}
      <div style={{ display: 'flex', gap: '10px', overflowX: 'auto', padding: '10px 0 20px', marginBottom: '20px', borderBottom: '1px solid #eee' }}>
        <button onClick={() => setSelectedCategory(null)} style={{ padding: '8px 16px', borderRadius: '20px', border: selectedCategory === null ? '2px solid #e91e63' : '1px solid #ddd', background: selectedCategory === null ? '#fce4ec' : '#fff', color: selectedCategory === null ? '#e91e63' : '#333', fontWeight: selectedCategory === null ? 'bold' : 'normal', cursor: 'pointer', whiteSpace: 'nowrap' }}>{t('catalog.allCategories')}</button>
        {categories.map(cat => (
          <button key={cat.id} onClick={() => setSelectedCategory(cat.id)} style={{ padding: '8px 16px', borderRadius: '20px', border: selectedCategory === cat.id ? '2px solid #e91e63' : '1px solid #ddd', background: selectedCategory === cat.id ? '#fce4ec' : '#fff', color: selectedCategory === cat.id ? '#e91e63' : '#333', fontWeight: selectedCategory === cat.id ? 'bold' : 'normal', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {getCategoryName(cat)}
          </button>
        ))}
      </div>

      {/* 📊 СЧЁТЧИК РЕЗУЛЬТАТОВ */}
      <div style={{ marginBottom: '20px', padding: '10px 15px', backgroundColor: '#e3f2fd', borderRadius: '8px', color: '#1976d2', fontWeight: '500' }}>
        {t('catalog.foundCount')} <strong>{filteredAndSortedProducts.length}</strong>
      </div>

      {/* 📦 СЕТКА ТОВАРОВ */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
        {filteredAndSortedProducts.length > 0 ? (
          filteredAndSortedProducts.map(product => <ProductCard key={product.id} product={product} user={user} />)
        ) : (
          <p style={{ textAlign: 'center', gridColumn: '1/-1', color: '#999', fontSize: '1.1rem', marginTop: '40px', padding: '40px' }}>{t('catalog.notFound')}</p>
        )}
      </div>
    </div>
  );
}