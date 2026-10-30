import { useState } from 'react';
import { supabase } from '../services/supabase';

export default function ImageUpload({ bucket, currentImage, onImageUploaded, entityId }) {
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (event) => {
    try {
      setUploading(true);
      const file = event.target.files[0];
      if (!file) return;

      // Проверяем размер (макс 5MB)
      if (file.size > 5 * 1024 * 1024) {
        alert('Файл слишком большой. Максимум 5MB');
        return;
      }

      // Проверяем тип файла
      if (!file.type.startsWith('image/')) {
        alert('Пожалуйста, загрузите изображение');
        return;
      }

      // Генерируем имя файла
      const fileExt = file.name.split('.').pop();
      const fileName = `${entityId}-${Date.now()}.${fileExt}`;
      const filePath = `${fileName}`;

      // Загружаем файл
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      // Получаем публичный URL
      const { data } = supabase.storage
        .from(bucket)
        .getPublicUrl(filePath);

      onImageUploaded(data.publicUrl);
    } catch (error) {
      console.error('Error uploading image:', error);
      alert('Ошибка загрузки: ' + error.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="image-upload">
      {currentImage && (
        <img 
          src={currentImage} 
          alt="Current" 
          style={{ width: '100%', maxHeight: '200px', objectFit: 'cover', marginBottom: '10px' }}
        />
      )}
      <label style={{ display: 'block', cursor: 'pointer', padding: '10px', background: '#f0f0f0', borderRadius: '5px', textAlign: 'center' }}>
        {uploading ? 'Загрузка...' : '📷 Загрузить фото'}
        <input
          type="file"
          accept="image/*"
          capture="environment" // Открывает камеру на мобильных
          onChange={handleFileChange}
          disabled={uploading}
          style={{ display: 'none' }}
        />
      </label>
    </div>
  );
}