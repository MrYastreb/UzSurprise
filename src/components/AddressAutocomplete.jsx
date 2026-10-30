// src/components/AddressAutocomplete.jsx
import { useState } from 'react';

export default function AddressAutocomplete({ onSelect, placeholder = "Введите адрес", initialValue = '' }) {
  const [address, setAddress] = useState(initialValue);

  const handleChange = (e) => {
    const value = e.target.value;
    setAddress(value);
    
    // Просто передаём адрес без координат
    if (onSelect) {
      onSelect({
        address: value,
        lat: null,
        lon: null
      });
    }
  };

  return (
    <input
      type="text"
      value={address}
      onChange={handleChange}
      placeholder={placeholder || 'Например: Ташкент, Амира Темура 50'}
      style={{
        width: '100%',
        padding: '12px 15px',
        borderRadius: '8px',
        border: '1px solid #ddd',
        fontSize: '1rem',
        boxSizing: 'border-box',
        transition: 'border-color 0.2s'
      }}
      onFocus={(e) => e.target.style.borderColor = '#2196f3'}
      onBlur={(e) => e.target.style.borderColor = '#ddd'}
    />
  );
}