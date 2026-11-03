// src/pages/EditShopPage.jsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';
import AddressAutocomplete from '../components/AddressAutocomplete';

export default function EditShopPage({ user }) {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [openTime, setOpenTime] = useState('09:00');
  const [closeTime, setCloseTime] = useState('21:00');
  const [image, setImage] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [shop, setShop] = useState(null);
  const [coordinates, setCoordinates] = useState(null);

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
    const fetchShop = async () => {
      try {
        setLoading(true);
        setError(null);
        
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          navigate('/login');
          return;
        }
        
        const { data: shopData, error: shopError } = await supabase
          .from('shops')
          .select('*')
          .eq('id', id)
          .single();
        
        if (shopError) {
          console.error('Error fetching shop:', shopError);
          setError(`${t('editShopPage.errFetch')}${shopError.message}`);
          setLoading(false);
          return;
        }
        
        if (!shopData) {
          setError(t('editShopPage.errNotFound'));
          setLoading(false);
          return;
        }
        
        if (shopData.owner_id !== session.user.id) {
          setError(t('editShopPage.errNotOwner'));
          navigate(`/shops/${id}`);
          return;
        }
        
        setShop(shopData);
        setName(shopData.name || '');
        setAddress(shopData.address || '');
        setPhone(shopData.phone || '');
        setDescription(shopData.description || '');
        setOpenTime(shopData.open_time ? shopData.open_time.slice(0, 5) : '09:00');
        setCloseTime(shopData.close_time ? shopData.close_time.slice(0, 5) : '21:00');
        setImageUrl(shopData.image_url || '');
        
        if (shopData.longitude && shopData.latitude) {
          setCoordinates({
            lon: shopData.longitude,
            lat: shopData.latitude
          });
        }
        
        if (shopData.image_url) {
          setPreviewUrl(shopData.image_url);
        }
        
        setIsAuthorized(true);
      } catch (err) {
        console.error('Unexpected error:', err);
        setError(`${t('editShopPage.errUnexpected')}${err.message}`);
      } finally {
        setLoading(false);
      }
    };
    
    if (id) {
      fetchShop();
    } else {
      setError(t('editShopPage.errMissingId'));
      setLoading(false);
    }
  }, [id, navigate, t]);

  const handleAddressSelect = (selectedAddress) => {
    setAddress(selectedAddress.address);
    setCoordinates({
      lon: selectedAddress.lon,
      lat: selectedAddress.lat
    });
  };

  const handleDragEnter = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e) => { e.preventDefault(); setIsDragging(false); };
  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files[0]) {
      handleImageUpload(files[0]);
    }
  };

  const handleCameraClick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.onchange = (e) => {
      const files = e.target.files;
      if (files && files[0]) {
        handleImageUpload(files[0]);
      }
    };
    input.click();
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      handleImageUpload(e.target.files[0]);
    }
  };

  const handleImageUpload = async (file) => {
    if (!file) return;
    
    if (!file.type.match('image.*')) {
      setError(t('editShopPage.errImageSelect'));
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
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: false
        });
      
      if (uploadError) {
        throw new Error(`${t('editShopPage.errUploadFailed')}${uploadError.message}`);
      }
      
      const { data: publicUrlData } = supabase
        .storage
        .from('shop-images')
        .getPublicUrl(fileName);
      
      if (publicUrlData?.publicUrl) {
        setImageUrl(publicUrlData.publicUrl);
      } else {
        throw new Error(t('editShopPage.errPublicUrl'));
      }
    } catch (err) {
      console.error('Error uploading image:', err);
      setError(err.message);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    
    if (!name.trim()) {
      setError(t('editShopPage.errNameReq'));
      setLoading(false);
      return;
    }
    
    if (!address.trim()) {
      setError(t('editShopPage.errAddressReq'));
      setLoading(false);
      return;
    }
    
    if (!phone.trim()) {
      setError(t('editShopPage.errPhoneReq'));
      setLoading(false);
      return;
    }
    
    try {
      const updateData = {
        name,
        address,
        phone,
        description,
        open_time: openTime || null,
        close_time: closeTime || null,
        image_url: imageUrl,
        longitude: coordinates?.lon || null,
        latitude: coordinates?.lat || null
      };
      
      const { error } = await supabase
        .from('shops')
        .update(updateData)
        .eq('id', id);
      
      if (error) {
        console.error('Supabase error details:', error);
        setError(`${t('editShopPage.errUpdateFailed')}${error.message}`);
        setLoading(false);
        return;
      }
      
      alert(t('editShopPage.successUpdate'));
      navigate(0); 
    } catch (err) {
      console.error('Unexpected error:', err);
      setError(`${t('editShopPage.errUnexpected')}${err.message}`);
      setLoading(false);
    }
  };

  const handleDeleteImage = async () => {
    if (!window.confirm(t('editShopPage.confirmDeleteImage'))) {
      return;
    }
    
    setLoading(true);
    setError(null);
    
    try {
      setImageUrl('');
      setPreviewUrl('');
      setImage(null);
      
      const { error } = await supabase
        .from('shops')
        .update({ image_url: null })
        .eq('id', id);
      
      if (error) throw error;
      
      setShop(prev => ({ ...prev, image_url: null }));
    } catch (err) {
      console.error('Error deleting shop image:', err);
      setError(`${t('editShopPage.errDeleteImage')}${err.message}`);
    } finally {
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

  if (error && !loading) {
    return (
      <div style={{ backgroundColor: '#ffdddd', color: 'red', padding: '15px', borderRadius: '8px', margin: '20px', textAlign: 'center' }}>
        {error}
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#f8f9fa', borderRadius: '8px', margin: '20px' }}>
        <h2 style={{ color: '#6c757d', marginBottom: '15px' }}>{t('editShopPage.accessDeniedTitle')}</h2>
        <p style={{ color: '#6c757d', marginBottom: '25px' }}>{t('editShopPage.accessDeniedText')}</p>
        <button onClick={() => navigate('/')} style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' }}>
          {t('editShopPage.toHome')}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto' }}>
      <h2 style={{ fontSize: '2rem', marginBottom: '20px', color: '#333', textAlign: 'center' }}>
        {t('editShopPage.title')}
      </h2>
      
      {error && (
        <div style={{ backgroundColor: '#ffdddd', color: 'red', padding: '15px', borderRadius: '8px', marginBottom: '20px', textAlign: 'center' }}>
          {error}
        </div>
      )}
      
      <form onSubmit={handleUpdate}>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('editShopPage.nameLabel')}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('editShopPage.addressLabel')}
          </label>
          <AddressAutocomplete
            onSelect={handleAddressSelect}
            placeholder={t('editShopPage.addressPlaceholder')}
            initialValue={address}
          />
          {coordinates && coordinates.lat !== null && coordinates.lon !== null && (
            <div style={{ fontSize: '0.85rem', color: '#4caf50', marginTop: '5px' }}>
              ✅ {t('editShopPage.coordinatesText')}: {coordinates.lat.toFixed(6)}, {coordinates.lon.toFixed(6)}
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', marginBottom: '20px' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>Время открытия</label>
            <input
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>Время закрытия</label>
            <input
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
            />
          </div>
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('editShopPage.phoneLabel')}
          </label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', boxSizing: 'border-box' }}
          />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>
            {t('editShopPage.descLabel')}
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
            {t('editShopPage.imageLabel')}
          </label>
          <div
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            style={{ border: isDragging ? '2px dashed #e91e63' : '2px dashed #ddd', borderRadius: '8px', padding: '40px 20px', textAlign: 'center', cursor: 'pointer' }}
          >
            <input type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} id="image-upload" />
            {previewUrl ? (
              <div style={{ textAlign: 'center' }}>
                <div style={{ position: 'relative', display: 'inline-block', marginBottom: '10px' }}>
                  <img src={previewUrl} alt="Preview" style={{ maxWidth: '100%', maxHeight: '200px', borderRadius: '8px', marginBottom: '10px' }} />
                  <button
                    type="button"
                    onClick={handleDeleteImage}
                    style={{ position: 'absolute', top: '5px', right: '5px', backgroundColor: '#e53935', color: 'white', border: 'none', borderRadius: '50%', width: '24px', height: '24px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    ×
                  </button>
                </div>
                <div style={{ fontSize: '0.9rem', color: '#666' }}>
                  {image ? image.name : t('editShopPage.imageLoaded')}
                </div>
              </div>
            ) : (
              <div>
                <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#666" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: '10px' }}>
                  <path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v12z"></path>
                  <polyline points="12 10 8 14 16 14"></polyline>
                </svg>
                <div style={{ fontSize: '0.9rem', color: '#666' }}>
                  {t('editShopPage.dragText')}<br />
                  {t('editShopPage.orChoose')} <span style={{ color: '#e91e63', cursor: 'pointer' }}>{t('editShopPage.selectFileText')}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: '#999', marginTop: '5px' }}>{t('editShopPage.cameraHint')}</div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '10px', justifyContent: 'space-between' }}>
            <label htmlFor="image-upload" style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.9rem', flex: 1, textAlign: 'center' }}>
              {t('editShopPage.chooseFileBtn')}
            </label>
            <button type="button" onClick={handleCameraClick} style={{ backgroundColor: '#666', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.9rem', flex: 1, textAlign: 'center' }}>
              {t('editShopPage.takePhotoBtn')}
            </button>
          </div>
        </div>
        
        <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
          <button
            type="submit"
            disabled={loading}
            style={{ flex: 1, padding: '12px 15px', fontSize: '1rem', backgroundColor: loading ? '#ccc' : '#e91e63', color: 'white', border: 'none', borderRadius: '4px', cursor: loading ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}
          >
            {loading ? t('editShopPage.saving') : t('editShopPage.saveBtn')}
          </button>
        </div>
      </form>
      
      <button
        onClick={() => navigate(-1)}
        style={{ width: '100%', padding: '12px 15px', fontSize: '1rem', backgroundColor: '#666', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', marginTop: '10px' }}
      >
        {t('editShopPage.backBtn')}
      </button>
    </div>
  );
}