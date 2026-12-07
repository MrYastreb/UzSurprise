// src/pages/Catalog.jsx
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { supabaseRestGet } from '../utils/supabaseClient';
import ProductCard from '../components/ProductCard';

const CATEGORY_TRANSLATIONS = {
  'Для детей': { uz: 'Bolalar uchun', en: 'For kids' },
  'Подарки': { uz: 'Sovğalar', en: 'Gifts' },
  'Цветы': { uz: 'Gullar', en: 'Flowers' }
};

const CATALOG_TIMEOUT_MS = 20000;

function withTimeout(promise, ms, timeoutMessage = 'Loading took too long') {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(timeoutMessage)), ms);
    })
  ]);
}

async function fetchWithRetry(path, retries = 1, delayMs = 600) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await withTimeout(supabaseRestGet(path), CATALOG_TIMEOUT_MS);
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastError;
}

export default function Catalog({ user }) {
  const { t, i18n } = useTranslation();
  const [products, setProducts] = useState([]);
  const [shops, setShops] = useState([]);
  const [categories, setCategories] = useState([]);

  const [selectedCategory, setSelectedCategory] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [selectedShop, setSelectedShop] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const currentUserId = user?.id || null;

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

  useEffect(() => {
    let cancelled = false;

    const fetchReferences = async () => {
      try {
        const [catsData, shopsData] = await Promise.all([
          fetchWithRetry('/categories?select=*&order=name_ru.asc'),
          fetchWithRetry('/shops?select=id,name,city,owner_id&order=name.asc')
        ]);

        if (cancelled) return;

        if (Array.isArray(catsData)) {
          setCategories(catsData);
        }
        if (Array.isArray(shopsData)) {
          setShops(shopsData);
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('Ошибка загрузки справочников:', err);
        }
      }
    };

    fetchReferences();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchProducts = useCallback(
    async ({ isBackground = false, isCancelled = () => false } = {}) => {
      if (!isBackground) {
        setLoading(true);
      }
      setError(null);

      try {
        let path =
          '/products?select=*,shops!inner(id,name,city,owner_id,address,phone,image_url)&order=created_at.desc';
        if (selectedCategory) {
          path += `&category_id=eq.${encodeURIComponent(selectedCategory)}`;
        }

        const productsData = await fetchWithRetry(path);
        if (isCancelled()) return;

        setProducts(Array.isArray(productsData) ? productsData : []);
        setError(null);
      } catch (err) {
        if (isCancelled()) return;
        console.warn('Ошибка загрузки товаров:', err);
        setError(err?.message || 'Failed to load products');
      } finally {
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [selectedCategory]
  );

  useEffect(() => {
    let cancelled = false;
    const hasExistingProducts = products.length > 0;

    fetchProducts({
      isBackground: hasExistingProducts,
      isCancelled: () => cancelled
    });

    return () => {
      cancelled = true;
    };
  }, [fetchProducts]);

  const ownerShopIds = useMemo(() => {
    if (!currentUserId) return new Set();
    const ids = new Set();
    shops.forEach((shop) => {
      if (shop.owner_id === currentUserId) {
        ids.add(shop.id);
      }
    });
    products.forEach((product) => {
      if (product.shops?.owner_id === currentUserId && product.shop_id) {
        ids.add(product.shop_id);
      }
    });
    return ids;
  }, [shops, products, currentUserId]);

  const filteredAndSortedProducts = useMemo(() => {
    let result = [...products];

    if (currentUserId) {
      result = result.filter(
        (p) => p.shops?.owner_id !== currentUserId && !ownerShopIds.has(p.shop_id)
      );
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((p) =>
        (p.name_ru && p.name_ru.toLowerCase().includes(q)) ||
        (p.name_uz && p.name_uz.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
      );
    }

    if (selectedShop) {
      result = result.filter((p) => p.shops?.id === selectedShop);
    }

    if (selectedCity) {
      result = result.filter((p) => p.shops?.city?.toLowerCase() === selectedCity.toLowerCase());
    }

    if (minPrice && !isNaN(parseFloat(minPrice))) {
      result = result.filter((p) => p.price >= parseFloat(minPrice));
    }
    if (maxPrice && !isNaN(parseFloat(maxPrice))) {
      result = result.filter((p) => p.price <= parseFloat(maxPrice));
    }

    if (sortBy === 'price_asc') {
      result.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      result.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'popularity') {
      result.sort((a, b) => (b.sales_count || 0) - (a.sales_count || 0));
    } else {
      result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    return result;
  }, [products, searchQuery, selectedShop, selectedCity, minPrice, maxPrice, sortBy, currentUserId, ownerShopIds]);

  const uniqueCities = useMemo(() => {
    const cities = new Set(shops.map((shop) => shop.city).filter(Boolean));
    return Array.from(cities).sort();
  }, [shops]);

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedShop('');
    setSelectedCity('');
    setMinPrice('');
    setMaxPrice('');
    setSortBy('newest');
  };

  if (loading && products.length === 0) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '200px' }}>
        <div style={{ border: '4px solid #f3f3f3', borderTop: '4px solid #802c3d', borderRadius: '50%', width: '30px', height: '30px', animation: 'spin 1s linear infinite' }}></div>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error && products.length === 0) {
    return (
      <div style={{ backgroundColor: '#fff3f3', color: '#d32f2f', padding: '24px', borderRadius: '8px', margin: '20px auto', maxWidth: '600px', textAlign: 'center', border: '1px solid #ffcdd2' }}>
        <div style={{ marginBottom: '12px', fontWeight: '600' }}>{error}</div>
        <button
          onClick={() => fetchProducts({ isBackground: false })}
          style={{ padding: '10px 20px', backgroundColor: '#802c3d', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer' }}
        >
          {t('shopsPage.retry') || 'Повторить'}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '10px', color: '#333', textAlign: 'center' }}>{t('catalog.title')}</h1>

      <p style={{ textAlign: 'center', color: '#666', fontSize: '1.05rem', marginBottom: '25px', maxWidth: '700px', marginInline: 'auto', lineHeight: '1.5' }}>
        {t('catalog.subtitle')}
      </p>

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
              {uniqueCities.map((city) => <option key={city} value={city}>{city}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', fontSize: '0.9rem', color: '#666' }}>🏪 {t('catalog.shop')}</label>
            <select value={selectedShop} onChange={(e) => setSelectedShop(e.target.value)} style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: '6px', fontSize: '0.95rem' }}>
              <option value="">{t('catalog.allShops')}</option>
              {shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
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

      <div style={{ display: 'flex', gap: '10px', overflowX: 'auto', padding: '10px 0 20px', marginBottom: '20px', borderBottom: '1px solid #eee' }}>
        <button onClick={() => setSelectedCategory(null)} style={{ padding: '8px 16px', borderRadius: '20px', border: selectedCategory === null ? '2px solid #802c3d' : '1px solid #ddd', background: selectedCategory === null ? '#f5e6e8' : '#fff', color: selectedCategory === null ? '#802c3d' : '#333', fontWeight: selectedCategory === null ? 'bold' : 'normal', cursor: 'pointer', whiteSpace: 'nowrap' }}>{t('catalog.allCategories')}</button>
        {categories.map((cat) => (
          <button key={cat.id} onClick={() => setSelectedCategory(cat.id)} style={{ padding: '8px 16px', borderRadius: '20px', border: selectedCategory === cat.id ? '2px solid #802c3d' : '1px solid #ddd', background: selectedCategory === cat.id ? '#f5e6e8' : '#fff', color: selectedCategory === cat.id ? '#802c3d' : '#333', fontWeight: selectedCategory === cat.id ? 'bold' : 'normal', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {getCategoryName(cat)}
          </button>
        ))}
      </div>

      <div style={{ marginBottom: '20px', padding: '10px 15px', backgroundColor: '#f8f5f5', borderRadius: '8px', color: '#802c3d', fontWeight: '500', border: '1px solid #eae0e0' }}>
        {t('catalog.foundCount')} <strong>{filteredAndSortedProducts.length}</strong>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
        {filteredAndSortedProducts.length > 0 ? (
          filteredAndSortedProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              user={user}
              ownerShopIds={ownerShopIds}
            />
          ))
        ) : (
          <p style={{ textAlign: 'center', gridColumn: '1/-1', color: '#999', fontSize: '1.1rem', marginTop: '40px', padding: '40px' }}>{t('catalog.notFound')}</p>
        )}
      </div>
    </div>
  );
}