// src/pages/LoginPage.jsx
import { useState } from 'react';
import { supabase } from '../utils/supabaseClient';
import { useTranslation } from 'react-i18next';

export default function LoginPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  
  // Храним тип/ключ ошибки («rateLimit», «success» или обычный текст) вместо готовой строки
  const [errorType, setErrorType] = useState(''); 
  const [successMessage, setSuccessMessage] = useState(false);

  // Вход через Email (Magic Link)
  const handleEmailLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorType('');
    setSuccessMessage(false);

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
      });

      if (error) throw error;
      setSuccessMessage(true);
    } catch (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes('rate limit') || lower.includes('email rate limit exceeded')) {
        setErrorType('rateLimit');
      } else {
        setErrorType(error.message);
      }
    } finally {
      setLoading(false);
    }
  };

  // Вход через Google
  const handleGoogleLogin = async () => {
    try {
      setErrorType('');
      setSuccessMessage(false);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + '/auth/v1/callback',
        },
      });

      if (error) throw error;
    } catch (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes('rate limit') || lower.includes('email rate limit exceeded')) {
        setErrorType('rateLimit');
      } else {
        setErrorType(error.message);
      }
    }
  };

  // Функция для динамического формирования текста ошибки под текущий язык
  const renderErrorMessage = () => {
    if (!errorType) return null;
    
    if (errorType === 'rateLimit') {
      return t('loginPage.errorMessage') + t('loginPage.rateLimitError');
    }
    
    // Если это какая-то другая системная ошибка
    return t('loginPage.errorMessage') + errorType;
  };

  return (
    <div style={{ 
      display: 'flex', 
      justifyContent: 'center', 
      alignItems: 'center', 
      minHeight: '80vh',
      backgroundColor: '#f8f9fa' 
    }}>
      <div style={{ 
        backgroundColor: 'white', 
        padding: '40px', 
        borderRadius: '12px', 
        boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
        width: '100%',
        maxWidth: '400px'
      }}>
        <h1 style={{ textAlign: 'center', color: '#e91e63', marginBottom: '10px' }}>
          Surprise
        </h1>
        <p style={{ textAlign: 'center', color: '#666', marginBottom: '30px' }}>
          {t('loginPage.subtitle')}
        </p>

        {/* Кнопка Google */}
        <button
          onClick={handleGoogleLogin}
          style={{
            width: '100%',
            padding: '12px',
            backgroundColor: 'white',
            color: '#333',
            border: '2px solid #ddd',
            borderRadius: '8px',
            fontSize: '1rem',
            fontWeight: '500',
            cursor: 'pointer',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            transition: 'all 0.3s'
          }}
          onMouseEnter={(e) => {
            e.target.style.borderColor = '#e91e63';
            e.target.style.backgroundColor = '#fff5f7';
          }}
          onMouseLeave={(e) => {
            e.target.style.borderColor = '#ddd';
            e.target.style.backgroundColor = 'white';
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          {t('loginPage.googleBtn')}
        </button>

        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          margin: '20px 0',
          color: '#999'
        }}>
          <div style={{ flex: 1, height: '1px', backgroundColor: '#ddd' }} />
          <span style={{ padding: '0 10px', fontSize: '0.9rem' }}>{t('loginPage.or')}</span>
          <div style={{ flex: 1, height: '1px', backgroundColor: '#ddd' }} />
        </div>

        {/* Форма Email */}
        <form onSubmit={handleEmailLogin}>
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500' }}>
              {t('loginPage.emailLabel')}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('loginPage.emailPlaceholder')}
              required
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #ddd',
                fontSize: '1rem',
                boxSizing: 'border-box'
              }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '14px',
              backgroundColor: loading ? '#ccc' : '#e91e63',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              fontSize: '1rem',
              fontWeight: '600',
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? t('loginPage.sendingBtn') : t('loginPage.sendLinkBtn')}
          </button>
        </form>

        {/* Блок для успешного сообщения */}
        {successMessage && (
          <div style={{ 
            marginTop: '20px', 
            padding: '12px', 
            borderRadius: '8px', 
            backgroundColor: '#d4edda',
            color: '#155724',
            textAlign: 'center',
            fontSize: '0.9rem'
          }}>
            {t('loginPage.successMessage')}
          </div>
        )}

        {/* Блок для ошибки — теперь текст генерируется динамически через функции перевода */}
        {errorType && (
          <div style={{ 
            marginTop: '20px', 
            padding: '12px', 
            borderRadius: '8px', 
            backgroundColor: '#f8d7da',
            color: '#721c24',
            textAlign: 'center',
            fontSize: '0.9rem'
          }}>
            {renderErrorMessage()}
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: '20px' }}>
          <span 
            onClick={() => { window.location.href = '/'; }} 
            style={{ color: '#e91e63', cursor: 'pointer', textDecoration: 'underline' }}
          >
            {t('loginPage.backHome')}
          </span>
        </div>
      </div>
    </div>
  );
}