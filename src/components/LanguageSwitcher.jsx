// src/components/LanguageSwitcher.jsx
import { useTranslation } from 'react-i18next';

export default function LanguageSwitcher() {
  const { i18n } = useTranslation();

  const languages = [
    { code: 'ru', name: 'RU' },
    { code: 'en', name: 'EN' },
    { code: 'uz', name: 'UZ' }
  ];

  return (
    <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
      {languages.map(lang => (
        <button
          key={lang.code}
          onClick={() => i18n.changeLanguage(lang.code)}
          style={{
            padding: '6px 12px',
            border: i18n.language === lang.code ? '2px solid #e91e63' : '1px solid #ccc',
            borderRadius: '6px',
            backgroundColor: i18n.language === lang.code ? '#fce4ec' : 'white',
            cursor: 'pointer',
            fontSize: '0.85rem',
            fontWeight: i18n.language === lang.code ? 'bold' : 'normal',
            color: '#333',
            minWidth: '50px'
          }}
          title={lang.name}
        >
          {lang.name}
        </button>
      ))}
    </div>
  );
}