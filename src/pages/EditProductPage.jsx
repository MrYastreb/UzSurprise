// src/pages/EditProductPage.jsx
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';

export default function EditProductPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  
  const [nameRu, setNameRu] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [image, setImage] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [product, setProduct] = useState(null);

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
    const fetchProduct = async () => {
      try {
        setLoading(true);
        setError(null);
        
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          navigate('/login');
          return;
        }

        const { data: productData, error: productError } = await supabase
          .from('products')
          .select(`*, shop:shops (owner_id)`)
          .eq('id', id)
          .single();

        if (productError) {
          console.error('Error fetching product:', productError);
          setError(t('editProductPage.errLoad', { error: productError.message }));
          setLoading(false);
          return;
        }
        
        if (!productData) {
          setError(t('editProductPage.errNotFound'));
          setLoading(false);
          return;
        }

        if (!productData.shop || productData.shop.owner_id !== session.user.id) {
          setError(t('editProductPage.errNotOwner'));
          setLoading(false);
          return;
        }

        setProduct(productData);
        setNameRu(productData.name_ru || '');
        setDescription(productData.description || '');
        setPrice(productData.price?.toString() || '');
        setImageUrl(productData.image_url || '');
        
        if (productData.image_url) {
          setPreviewUrl(productData.image_url);
        }
        
        setIsAuthorized(true);
      } catch (err) {
        console.error('Unexpected error:', err);
        setError(t('editProductPage.errUnexpected', { error: err.message }));
      } finally {
        setLoading(false);
      }
    };

    if (id) {
      fetchProduct();
    } else {
      setError(t('editProductPage.errMissingId'));
      setLoading(false);
    }
  }, [id, navigate, t]);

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
      setError(t('editProductPage.errImage'));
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
      
      if (uploadError) throw new Error(uploadError.message);
      
      const { data: publicUrlData } = supabase.storage.from('product-images').getPublicUrl(fileName);
      
      if (publicUrlData?.publicUrl) {
        setImageUrl(publicUrlData.publicUrl);
      } else {
        throw new Error(t('editProductPage.errUrl'));
      }
    } catch (err) {
      console.error('Error uploading image:', err);
      setError(t('editProductPage.errUpload', { error: err.message }));
    }
  };

  const handleDeleteImage = async () => {
    if (!window.confirm(t('editProductPage.confirmDeleteImage'))) return;
    
    try {
      setPreviewUrl('');
      setImageUrl('');
      setImage(null);
      
      const { error } = await supabase
        .from('products')
        .update({ image_url: null })
        .eq('id', id);
      
      if (error) throw error;
      alert(t('editProductPage.successImageDeleted'));
    } catch (err) {
      console.error('Error deleting image:', err);
      setError(t('editProductPage.errDeleteImg', { error: err.message }));
    }
  };

  const handleUpdateProduct = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!nameRu.trim()) { setError(t('editProductPage.errNameReq')); setLoading(false); return; }
    if (!description.trim()) { setError(t('editProductPage.errDescReq')); setLoading(false); return; }
    if (!price || isNaN(parseFloat(price)) || parseFloat(price) <= 0) { 
      setError(t('editProductPage.errPrice')); setLoading(false); return; 
    }
    
    try {
      const { error } = await supabase
        .from('products')
        .update({
          name_ru: nameRu,
          description,
          price: parseFloat(price),
          image_url: imageUrl
        })
        .eq('id', id);

      if (error) {
        console.error('Supabase error details:', error);
        setError(t('editProductPage.errUpdate', { error: error.message }));
        setLoading(false);
        return;
      }

      navigate(`/shops/${product.shop_id}`);
    } catch (err) {
      console.error('Unexpected error:', err);
      setError(t('editProductPage.errUnexpected', { error: err.message }));
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(t('editProductPage.confirmDeleteProduct'))) return;
    
    setLoading(true);
    setError(null);
    
    try {
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) throw error;
      navigate(`/shops/${product.shop_id}`);
    } catch (err) {
      console.error('Error deleting product:', err);
      setError(t('editProductPage.errDelete', { error: err.message }));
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
      <div style={{ backgroundColor: '#ffdddd', color: 'red', padding: '15px', borderRadius: '8px', margin: '20px', textAlign: 'center' }}>{error}</div>
    );
  }

  if (!isAuthorized) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#f8f9fa', borderRadius: '8px', margin: '20px' }}>
        <h2 style={{ color: '#6c757d', marginBottom: '15px' }}>{t('editProductPage.accessDeniedTitle')}</h2>
        <p style={{ color: '#6c757d', marginBottom: '25px' }}>{t('editProductPage.accessDeniedText')}</p>
        <button onClick={() => navigate('/')} style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' }}>
          {t('editProductPage.toHome')}
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto' }}>
      <h2 style={{ fontSize: '2rem', marginBottom: '20px', color: '#333', textAlign: 'center' }}>{t('editProductPage.title')}</h2>
      
      {error && (
        <div style={{ backgroundColor: '#ffdddd', color: 'red', padding: '15px', borderRadius: '8px', marginBottom: '20px', textAlign: 'center' }}>{error}</div>
      )}
      
      <form onSubmit={handleUpdateProduct}>
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('editProductPage.nameLabel')}</label>
          <input type="text" value={nameRu} onChange={(e) => setNameRu(e.target.value)} required 
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem' }}
            onFocus={(e) => e.target.style.borderColor = '#e91e63'} onBlur={(e) => e.target.style.borderColor = '#ddd'} />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('editProductPage.descLabel')}</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} required 
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem', minHeight: '100px' }}
            onFocus={(e) => e.target.style.borderColor = '#e91e63'} onBlur={(e) => e.target.style.borderColor = '#ddd'} />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('editProductPage.priceLabel')}</label>
          <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} required min="0" step="0.01"
            style={{ width: '100%', padding: '10px 15px', border: '1px solid #ddd', borderRadius: '4px', fontSize: '1rem' }}
            onFocus={(e) => e.target.style.borderColor = '#e91e63'} onBlur={(e) => e.target.style.borderColor = '#ddd'} />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '500', color: '#333' }}>{t('editProductPage.imageLabel')}</label>
          
          <div onDragEnter={handleDragEnter} onDragLeave={handleDragLeave} onDragOver={handleDragOver} onDrop={handleDrop}
            style={{ border: isDragging ? '2px dashed #e91e63' : '2px dashed #ddd', borderRadius: '8px', padding: '40px 20px', textAlign: 'center', cursor: 'pointer' }}>
            
            <input type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} id="image-upload" />
            
            {previewUrl ? (
              <div style={{ textAlign: 'center' }}>
                <img src={previewUrl} alt="Preview" style={{ maxWidth: '100%', maxHeight: '200px', borderRadius: '8px', marginBottom: '10px' }} />
                <div style={{ fontSize: '0.9rem', color: '#666' }}>{image ? image.name : t('editProductPage.imageLoaded')}</div>
              </div>
            ) : (
              <div>
                <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#666" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: '10px' }}>
                  <path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v12z"></path>
                  <polyline points="12 10 8 14 16 14"></polyline>
                </svg>
                <div style={{ fontSize: '0.9rem', color: '#666' }}>
                  {t('editProductPage.dragText')}<br />
                  yoki <span style={{ color: '#e91e63', cursor: 'pointer' }}>{t('editProductPage.selectFileText')}</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: '#999', marginTop: '5px' }}>{t('editProductPage.cameraHint')}</div>
              </div>
            )}
          </div>
          
          <div style={{ display: 'flex', gap: '10px', marginTop: '10px', justifyContent: 'space-between' }}>
            <label htmlFor="image-upload" style={{ backgroundColor: '#e91e63', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.9rem', flex: 1, textAlign: 'center' }}>
              {t('editProductPage.chooseFileBtn')}
            </label>
            <button type="button" onClick={handleCameraClick} style={{ backgroundColor: '#666', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.9rem', flex: 1, textAlign: 'center' }}>
              {t('editProductPage.takePhotoBtn')}
            </button>
          </div>
          
          {previewUrl && (
            <button
              type="button"
              onClick={handleDeleteImage}
              disabled={loading}
              style={{
                width: '100%',
                marginTop: '10px',
                backgroundColor: '#ffebee',
                color: '#e53935',
                border: '1px solid #e53935',
                padding: '8px 15px',
                borderRadius: '4px',
                cursor: loading ? 'not-allowed' : 'pointer',
                fontSize: '0.9rem'
              }}
            >
              {t('editProductPage.deleteImageBtn')}
            </button>
          )}
          
          <input type="hidden" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
        </div>
        
        <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
          <button type="submit" disabled={loading} style={{ flex: 1, padding: '12px 15px', fontSize: '1rem', backgroundColor: loading ? '#ccc' : '#e91e63', color: 'white', border: 'none', borderRadius: '4px', cursor: loading ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
            {loading ? t('editProductPage.saving') : t('editProductPage.saveBtn')}
          </button>
          <button type="button" onClick={handleDelete} disabled={loading} style={{ flex: 1, padding: '12px 15px', fontSize: '1rem', backgroundColor: loading ? '#ccc' : '#e53935', color: 'white', border: 'none', borderRadius: '4px', cursor: loading ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
            {loading ? t('editProductPage.deleting') : t('editProductPage.deleteProductBtn')}
          </button>
        </div>
      </form>

      <button onClick={() => navigate(-1)} style={{ width: '100%', padding: '12px 15px', fontSize: '1rem', backgroundColor: '#666', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', marginTop: '10px' }}>
        {t('editProductPage.backBtn')}
      </button>
    </div>
  );
}