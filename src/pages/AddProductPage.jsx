// src/pages/AddProductPage.jsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';

export default function AddProductPage() {
  const { t, i18n } = useTranslation();
  const { shopId } = useParams();
  const navigate = useNavigate();
  const [nameRu, setNameRu] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [image, setImage] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [shopExists, setShopExists] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');

  // Функция для динамического выбора названия категории в зависимости от текущего языка
  const getCategoryName = (cat) => {
    const currentLang = i18n.language; // 'ru', 'uz' или 'en'
    if (currentLang === 'uz') return cat.name_uz || cat.name_ru;
    if (currentLang === 'en') return cat.name_en || cat.name_ru;
    return cat.name_ru || cat.name;
  };

  const normalizeFileName = (fileName) => {
    const cyrillicMap = {
      'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd',
      'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i',
      'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n',
      'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't',
      'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'ts', 'ч': 'ch',
      'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '',
      'э': 'e', 'ю': 'yu', 'я': 'ya'
    };
    let normalized = fileName.replace(/[а-яА-ЯёЁ]/g, char =>
      cyrillicMap[char.toLowerCase()] || ''
    ).toLowerCase();
    normalized = normalized.replace(/[^a-z0-9.-]/g, '-');
    normalized = normalized.replace(/-+/g, '-');
    normalized = normalized.replace(/^-+|-+$/g, '');
    return normalized || 'file';
  };

  useEffect(() => {
    const checkAuthorization = async () => {
      try {
        setLoading(true);
        setError(null);
        const { data: cats } = await supabase
          .from('categories')
          .select('*')
          .order('name_ru');
        setCategories(cats || []);
        
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          navigate('/login');
          return;
        }
        
        const { data: shopData, error: shopError } = await supabase
          .from('shops')
          .select('owner_id')
          .eq('id', shopId)
          .single();
        
        if (shopError || !shopData) {
          setShopExists(false);
          setError(t('addProductPage.errShopNotFound'));
          setLoading(false);
          return;
        }
        
        if (shopData.owner_id !== session.user.id) {
          setError(t('addProductPage.errNotOwner'));
          navigate(`/shops/${shopId}`);
          return;
        }
        
        setIsAuthorized(true);
      } catch (err) {
        setError(`${t('addProductPage.errAuth')}${err.message}`);
      } finally {
        setLoading(false);
      }
    };
    
    if (shopId) {
      checkAuthorization();
    } else {
      setError(t('addProductPage.errMissingShopId'));
      setLoading(false);
    }
  }, [shopId, navigate, t]);

  const handleDragEnter = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e) => { e.preventDefault(); setIsDragging(false); };
  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files[0]) handleImageUpload(files[0]);
  };

  const handleCameraClick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.onchange = (e) => {
      const files = e.target.files;
      if (files && files[0]) handleImageUpload(files[0]);
    };
    input.click();
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) handleImageUpload(e.target.files[0]);
  };

  const handleImageUpload = async (file) => {
    if (!file) return;
    if (!file.type.match('image.*')) {
      setError(t('addProductPage.errUpload'));
      return;
    }
    
    const preview = URL.createObjectURL(file);
    setPreviewUrl(preview);
    setImage(file);
    
    try {
      const cleanName = normalizeFileName(file.name);
      const fileName = `${Date.now()}-${cleanName}`;
      const { error: uploadError } = await supabase
        .storage
        .from('product-images')
        .upload(fileName, file, { cacheControl: '3600', upsert: false });
      
      if (uploadError) throw new Error(`${t('addProductPage.errUploadFailed')}${uploadError.message}`);
      
      const { data: publicUrlData } = supabase
        .storage
        .from('product-images')
        .getPublicUrl(fileName);
      
      if (publicUrlData?.publicUrl) {
        setImageUrl(publicUrlData.publicUrl);
      } else {
        throw new Error(t('addProductPage.errPublicUrl'));
      }
    } catch (err) {
      console.error('Error uploading image:', err);
      setError(err.message);
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    
    if (!nameRu.trim()) {
      setError(t('addProductPage.errName'));
      setLoading(false);
      return;
    }
    if (!description.trim()) {
      setError(t('addProductPage.errDescription'));
      setLoading(false);
      return;
    }
    if (!price || isNaN(parseFloat(price)) || parseFloat(price) <= 0) {
      setError(t('addProductPage.errPrice'));
      setLoading(false);
      return;
    }
    if (!imageUrl.trim()) {
      setError(t('addProductPage.errImage'));
      setLoading(false);
      return;
    }
    
    try {
      const { error } = await supabase
        .from('products')
        .insert({
          name_ru: nameRu,
          description,
          price: parseFloat(price),
          image_url: imageUrl,
          shop_id: shopId,
          category_id: selectedCategory || null,
          created_at: new Date().toISOString()
        });
      
      if (error) {
        console.error('Supabase error details:', error);
        setError(`${t('addProductPage.errAddFailed')}${error.message}`);
        setLoading(false);
        return;
      }
      
      navigate(`/shops/${shopId}`);
    } catch (err) {
      console.error('Unexpected error:', err);
      setError(`${t('addProductPage.errUnexpected')}${err.message}`);
      setLoading(false);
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

  if (!shopExists) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#f8f9fa', borderRadius: '8px', margin: '20px' }}>
        <h2 style={{ color: '#6c757d', marginBottom: '15px' }}>{t('addProductPage.shopNotFoundTitle')}</h2>
        <p style={{ color: '#6c757d', marginBottom: '25px' }}>{t('addProductPage.shopNotFoundText')}</p>
        <button onClick={() => navigate('/')} style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' }}>
          {t('addProductPage.toHome')}
        </button>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#f8f9fa', borderRadius: '8px', margin: '20px' }}>
        <h2 style={{ color: '#6c757d', marginBottom: '15px' }}>{t('addProductPage.accessDeniedTitle')}</h2>
        <p style={{ color: '#6c757d', marginBottom: '25px' }}>{t('addProductPage.accessDeniedText')}</p>
        <button onClick={() => navigate('/')} style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' }}>
          {t('addProductPage.toHome')}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto', boxSizing: 'border-box' }}>
      <h2 style={{ fontSize: '2rem', marginBottom: '20px', color: '#333', textAlign: 'center' }}>
        {t('addProductPage.title')}
      </h2>
      
      {error && (
        <div style={{ backgroundColor: '#ffebee', color: '#c62828', padding: '15px', borderRadius: '8px', marginBottom: '20px', textAlign: 'center' }}>
          {error}
        </div>
      )}
      
      <form onSubmit={handleAddProduct}>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('addProductPage.category')}
          </label>
          <select 
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          >
            <option value="">{t('addProductPage.noCategory')}</option>
            {categories.map(cat => (
              <option key={cat.id} value={cat.id}>
                {getCategoryName(cat)}
              </option>
            ))}
          </select>
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('addProductPage.name')}
          </label>
          <input 
            type="text" 
            value={nameRu} 
            onChange={(e) => setNameRu(e.target.value)} 
            required 
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('addProductPage.description')}
          </label>
          <textarea 
            value={description} 
            onChange={(e) => setDescription(e.target.value)} 
            required 
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', minHeight: '100px', boxSizing: 'border-box' }}
          />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('addProductPage.price')}
          </label>
          <input 
            type="number" 
            value={price} 
            onChange={(e) => setPrice(e.target.value)} 
            required 
            min="0"
            step="0.01"
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('addProductPage.image')}
          </label>
          <div 
            onDragEnter={handleDragEnter} 
            onDragLeave={handleDragLeave} 
            onDragOver={handleDragOver} 
            onDrop={handleDrop}
            style={{ 
              border: isDragging ? '2px dashed #e91e63' : '2px dashed #ddd', 
              borderRadius: '8px', 
              padding: '40px 20px', 
              textAlign: 'center', 
              cursor: 'pointer',
              backgroundColor: previewUrl ? '#f9f9f9' : '#fafafa',
              boxSizing: 'border-box'
            }}
          >
            <input type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} id="image-upload" />
            
            {previewUrl ? (
              <div style={{ textAlign: 'center' }}>
                <div style={{ position: 'relative', display: 'inline-block' }}>
                  <img src={previewUrl} alt="Preview" style={{ maxWidth: '100%', maxHeight: '200px', borderRadius: '8px', marginBottom: '10px' }} />
                  <button 
                    type="button" 
                    onClick={() => { setImage(null); setPreviewUrl(''); setImageUrl(''); }}
                    style={{ 
                      position: 'absolute', top: '-10px', right: '-10px', background: '#e53935', color: 'white', 
                      border: 'none', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' 
                    }}
                  >
                    ×
                  </button>
                </div>
                <div style={{ fontSize: '0.9rem', color: '#666' }}>{image ? image.name : ''}</div>
              </div>
            ) : (
              <div>
                <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#666" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: '10px' }}>
                  <path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v12z"></path>
                  <polyline points="12 10 8 14 16 14"></polyline>
                </svg>
                <div style={{ fontSize: '0.9rem', color: '#666' }}>
                  {t('addProductPage.dragText')}<br />
                  {t('addProductPage.orChoose')} <span style={{ color: '#e91e63', cursor: 'pointer' }}>{t('addProductPage.selectFileText')}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: '#999', marginTop: '5px' }}>{t('addProductPage.cameraHint')}</div>
              </div>
            )}
          </div>
          
          <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
            <label htmlFor="image-upload" style={{ flex: 1, backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '8px', borderRadius: '4px', cursor: 'pointer', textAlign: 'center' }}>
              {t('addProductPage.chooseFileBtn')}
            </label>
            <button type="button" onClick={handleCameraClick} style={{ flex: 1, backgroundColor: '#666', color: 'white', border: 'none', padding: '8px', borderRadius: '4px', cursor: 'pointer' }}>
              {t('addProductPage.takePhotoBtn')}
            </button>
          </div>
        </div>
        
        <button 
          type="submit" 
          disabled={loading}
          style={{ width: '100%', padding: '12px 15px', fontSize: '1rem', backgroundColor: loading ? '#ccc' : '#e91e63', color: 'white', border: 'none', borderRadius: '4px', cursor: loading ? 'not-allowed' : 'pointer', fontWeight: 'bold', marginBottom: '10px', boxSizing: 'border-box' }}
        >
          {loading ? t('addProductPage.submitting') : t('addProductPage.submitBtn')}
        </button>
      </form>
      
      <button onClick={() => navigate(-1)} style={{ width: '100%', padding: '12px 15px', fontSize: '1rem', backgroundColor: '#666', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', boxSizing: 'border-box' }}>
        {t('addProductPage.backBtn')}
      </button>
    </div>
  );
}