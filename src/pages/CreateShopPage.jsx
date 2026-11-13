// src/pages/CreateShopPage.jsx
import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import AddressAutocomplete from '../components/AddressAutocomplete';

export default function CreateShopPage({ user, onShopCreated }) {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    address: '',
    city: '',
    phone: '',
    openTime: '09:00',
    closeTime: '21:00',
    coordinates: null
  });
  
  const [image, setImage] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [agreedToPartnerOffer, setAgreedToPartnerOffer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();
  const MAX_SHOPS = 2;

  useEffect(() => {
    const checkShopLimit = async () => {
      if (!user) return;
      const { data, error } = await supabase
        .from('shops')
        .select('id')
        .eq('owner_id', user.id);
      
      if (error) {
        console.error('Error checking shop limit:', error);
        return;
      }
      
      if (data && data.length >= MAX_SHOPS) {
        setError(t('createShopPage.maxShopsError', { max: MAX_SHOPS }));
      }
    };
    
    checkShopLimit();
  }, [user, t]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleAddressSelect = (selectedAddress) => {
    setFormData(prev => ({
      ...prev,
      address: selectedAddress.address,
      coordinates: {
        lon: selectedAddress.lon,
        lat: selectedAddress.lat
      }
    }));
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
      setError(t('createShopPage.errImage'));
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
        .from('shop-images')
        .upload(fileName, file, { cacheControl: '3600', upsert: false });
      
      if (uploadError) throw new Error(`Ошибка загрузки изображения: ${uploadError.message}`);
      
      const { data: publicUrlData } = supabase
        .storage
        .from('shop-images')
        .getPublicUrl(fileName);
      
      if (publicUrlData?.publicUrl) setImageUrl(publicUrlData.publicUrl);
    } catch (err) {
      console.error('Error uploading image:', err);
      setError(err.message);
    }
  };

  const handleDeleteImage = () => {
    setImage(null);
    setImageUrl('');
    setPreviewUrl('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    
    if (!user) {
      setError(t('createShopPage.errAuth'));
      return;
    }

    if (!agreedToPartnerOffer) {
      setError(t('createShopPage.errPartnerAgreement'));
      return;
    }
    
    if (!formData.name) {
      setError(t('createShopPage.errNameRequired'));
      return;
    }
    
    try {
      setLoading(true);
      
      const { data: existingShops, error: shopsError } = await supabase
        .from('shops')
        .select('id')
        .eq('owner_id', user.id);
      
      if (shopsError) throw shopsError;
      
      if (existingShops && existingShops.length >= MAX_SHOPS) {
        setError(t('createShopPage.errMaxLimit', { max: MAX_SHOPS }));
        return;
      }
      
      const { data: newShop, error: shopError } = await supabase
        .from('shops')
        .insert({
          name: formData.name,
          description: formData.description,
          address: formData.address,
          city: formData.city,
          phone: formData.phone,
          open_time: formData.openTime || null,
          close_time: formData.closeTime || null,
          image_url: imageUrl,
          owner_id: user.id,
          longitude: formData.coordinates?.lon || null,
          latitude: formData.coordinates?.lat || null
        })
        .select()
        .single();
      
      if (shopError) throw shopError;
      
      const { error: walletError } = await supabase
        .from('shop_wallets')
        .insert({ shop_id: newShop.id, balance: 0 });
      
      if (walletError) console.error('Ошибка кошелька:', walletError);
      
      setSuccess(true);
      if (onShopCreated) onShopCreated(newShop);
      setTimeout(() => navigate(`/shops/${newShop.id}`), 1500);
    } catch (err) {
      console.error('Error creating shop:', err);
      setError(t('createShopPage.errGeneral', { error: err.message }));
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '200px', textAlign: 'center' }}>
        <div style={{ backgroundColor: '#e8f5e9', color: '#1b5e20', padding: '20px', borderRadius: '8px', border: '1px solid #c8e6c9' }}>
          <h3>{t('createShopPage.successTitle')}</h3>
          <p>{t('createShopPage.successRedirect')}</p>
        </div>
      </div>
    );
  }

  const isSubmitDisabled = loading || !agreedToPartnerOffer;

  return (
    <div style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '2rem', marginBottom: '20px', color: '#333', textAlign: 'center' }}>
        {t('createShopPage.title')}
      </h1>
      
      {error && (
        <div style={{ backgroundColor: '#ffdddd', color: 'red', padding: '15px', borderRadius: '8px', margin: '20px 0', textAlign: 'center' }}>
          {error}
        </div>
      )}
      
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '20px' }}>
        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>{t('createShopPage.nameLabel')}</label>
          <input
            type="text"
            name="name"
            value={formData.name}
            onChange={handleChange}
            placeholder={t('createShopPage.namePlaceholder')}
            required
            style={{ width: '100%', padding: '10px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          />
        </div>
        
        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>{t('createShopPage.descLabel')}</label>
          <textarea
            name="description"
            value={formData.description}
            onChange={handleChange}
            placeholder={t('createShopPage.descPlaceholder')}
            rows="3"
            style={{ width: '100%', padding: '10px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', resize: 'vertical', boxSizing: 'border-box' }}
          />
        </div>
        
        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>{t('createShopPage.cityLabel')}</label>
          <input
            type="text"
            name="city"
            value={formData.city}
            onChange={handleChange}
            placeholder={t('createShopPage.cityPlaceholder')}
            required
            style={{ width: '100%', padding: '10px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          />
        </div>
        
        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>
            {t('createShopPage.addressLabel')}
          </label>
          <AddressAutocomplete
            onSelect={handleAddressSelect}
            placeholder={t('createShopPage.addressPlaceholder')}
          />
          
          {formData.coordinates && formData.coordinates.lat !== null && formData.coordinates.lon !== null && (
            <div style={{ marginTop: '10px' }}>
              <div style={{ fontSize: '0.85rem', color: '#4caf50', marginBottom: '8px' }}>
                {t('createShopPage.coordinates')} {formData.coordinates.lat.toFixed(6)}, {formData.coordinates.lon.toFixed(6)}
              </div>
              
              <div style={{ width: '100%', height: '180px', borderRadius: '8px', overflow: 'hidden', border: '1px solid #ddd' }}>
                <iframe
                  title="Shop Location Map"
                  width="100%"
                  height="100%"
                  frameBorder="0"
                  src={`https://s.2gis.com/widget?type=full&point=${formData.coordinates.lon},${formData.coordinates.lat}&zoom=16`}
                  style={{ border: 0 }}
                ></iframe>
              </div>
            </div>
          )}
        </div>
        
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>Время открытия</label>
            <input
              type="time"
              name="openTime"
              value={formData.openTime}
              onChange={handleChange}
              style={{ width: '100%', padding: '10px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>Время закрытия</label>
            <input
              type="time"
              name="closeTime"
              value={formData.closeTime}
              onChange={handleChange}
              style={{ width: '100%', padding: '10px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>{t('createShopPage.phoneLabel')}</label>
          <input
            type="tel"
            name="phone"
            value={formData.phone}
            onChange={handleChange}
            placeholder={t('createShopPage.phonePlaceholder')}
            style={{ width: '100%', padding: '10px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          />
        </div>
        
        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500' }}>{t('createShopPage.imageLabel')}</label>
          <div
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            style={{
              border: isDragging ? '2px dashed #e91e63' : '2px dashed #ddd',
              borderRadius: '8px',
              padding: '20px',
              textAlign: 'center',
              cursor: 'pointer',
              backgroundColor: '#fafafa',
              transition: 'border-color 0.2s'
            }}
          >
            <input type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} id="image-upload" />
            {previewUrl ? (
              <div style={{ position: 'relative', display: 'inline-block' }}>
                <img src={previewUrl} alt="Preview" style={{ maxWidth: '100%', maxHeight: '200px', borderRadius: '8px', marginBottom: '10px' }} />
                <button type="button" onClick={handleDeleteImage} style={{ position: 'absolute', top: '-10px', right: '-10px', background: '#e53935', color: 'white', border: 'none', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                <div style={{ fontSize: '0.8rem', color: '#666' }}>{t('createShopPage.imageLoaded')}</div>
              </div>
            ) : (
              <div>
                <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#666" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: '10px' }}>
                  <path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v12z"></path>
                  <polyline points="12 10 8 14 16 14"></polyline>
                </svg>
                <div style={{ fontSize: '0.9rem', color: '#666' }}>
                  {t('createShopPage.dragText')} <span style={{ color: '#e91e63', cursor: 'pointer' }}>{t('createShopPage.selectFileText')}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: '#999', marginTop: '5px' }}>
                  {t('createShopPage.cameraHint')}
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
            <label htmlFor="image-upload" style={{ flex: 1, backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '8px', borderRadius: '4px', cursor: 'pointer', textAlign: 'center', fontSize: '0.9rem' }}>
              {t('createShopPage.chooseFileBtn')}
            </label>
            <button type="button" onClick={handleCameraClick} style={{ flex: 1, backgroundColor: '#666', color: 'white', border: 'none', padding: '8px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.9rem' }}>
              {t('createShopPage.takePhotoBtn')}
            </button>
          </div>
        </div>

        {/* Чекбокс согласия с Договором партнёра через i18n */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', backgroundColor: '#f8f9fa', padding: '14px', borderRadius: '8px', border: '1px solid #eee' }}>
          <input
            id="partner-offer-agreement"
            type="checkbox"
            checked={agreedToPartnerOffer}
            onChange={(e) => setAgreedToPartnerOffer(e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', cursor: 'pointer', accentColor: '#e91e63' }}
          />
          <label htmlFor="partner-offer-agreement" style={{ fontSize: '0.92rem', color: '#444', cursor: 'pointer', lineHeight: '1.45' }}>
            {t('createShopPage.partnerAgreement')}{' '}
            <Link to="/partner-offer" target="_blank" rel="noopener noreferrer" style={{ color: '#e91e63', textDecoration: 'underline', fontWeight: '500' }}>
              Договора присоединения для партнёров
            </Link>
            {' '}и{' '}
            <Link to="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: '#e91e63', textDecoration: 'underline', fontWeight: '500' }}>
              Политики конфиденциальности
            </Link>.
          </label>
        </div>
        
        <button
          type="submit"
          disabled={isSubmitDisabled}
          style={{
            backgroundColor: isSubmitDisabled ? '#ccc' : '#e91e63',
            color: 'white',
            border: 'none',
            padding: '12px 20px',
            borderRadius: '4px',
            cursor: isSubmitDisabled ? 'not-allowed' : 'pointer',
            fontSize: '1rem',
            marginTop: '5px',
            transition: 'background-color 0.2s'
          }}
        >
          {loading ? t('createShopPage.submitting') : t('createShopPage.submitBtn')}
        </button>
      </form>
    </div>
  );
}