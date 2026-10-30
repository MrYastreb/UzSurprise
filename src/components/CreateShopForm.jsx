// src/components/CreateShopForm.jsx
import { useState } from 'react';
import { supabase } from '../services/supabase';

export default function CreateShopForm() {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    
    const { data: user, error: userError } = await supabase.auth.getUser();
    
    if (userError) {
      setError('Ошибка получения данных пользователя');
      return;
    }
    
    const { data, error } = await supabase
      .from('shops')
      .insert([
        {
          owner_id: user.user.id,
          name,
          address,
          phone,
          description,
          created_at: new Date().toISOString()
        }
      ]);
      
    if (error) {
      setError(`Ошибка: ${error.message}`);
    } else {
      setSuccess(true);
      setName('');
      setAddress('');
      setPhone('');
      setDescription('');
    }
  };

  return (
    <div className="create-shop-form" style={{
      maxWidth: '600px',
      margin: '20px auto',
      padding: '20px',
      border: '1px solid #eee',
      borderRadius: '8px'
    }}>
      <h2>Создать магазин</h2>
      
      {success && (
        <div style={{ 
          backgroundColor: '#e6f7e6', 
          color: 'green', 
          padding: '10px', 
          borderRadius: '4px',
          marginBottom: '15px'
        }}>
          Магазин успешно создан!
        </div>
      )}
      
      {error && (
        <div style={{ 
          backgroundColor: '#ffdddd', 
          color: 'red', 
          padding: '10px', 
          borderRadius: '4px',
          marginBottom: '15px'
        }}>
          {error}
        </div>
      )}
      
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px' }}>
            Название магазина
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{
              width: '100%',
              padding: '10px',
              border: '1px solid #ddd',
              borderRadius: '4px'
            }}
          />
        </div>
        
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px' }}>
            Адрес
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            required
            style={{
              width: '100%',
              padding: '10px',
              border: '1px solid #ddd',
              borderRadius: '4px'
            }}
          />
        </div>
        
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px' }}>
            Телефон
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            style={{
              width: '100%',
              padding: '10px',
              border: '1px solid #ddd',
              borderRadius: '4px'
            }}
          />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px' }}>
            Описание
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            rows="4"
            style={{
              width: '100%',
              padding: '10px',
              border: '1px solid #ddd',
              borderRadius: '4px'
            }}
          />
        </div>
        
        <button 
          type="submit"
          style={{
            backgroundColor: '#e91e63',
            color: 'white',
            border: 'none',
            padding: '10px 15px',
            borderRadius: '4px',
            width: '100%',
            cursor: 'pointer'
          }}
        >
          Создать магазин
        </button>
      </form>
    </div>
  );
}