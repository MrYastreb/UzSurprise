// src/pages/AdminPanel.jsx
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';

export default function AdminPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading, isAdminOrOwner } = useAuth();

  if (loading) {
    return <div>{t('common.loading')}</div>;
  }

  if (!user) {
    navigate('/login');
    return null;
  }

  if (!isAdminOrOwner) {
    navigate('/');
    return null;
  }

  const roleText = isAdminOrOwner ? t('adminPanel.roleOwnerAdmin') : t('adminPanel.roleUser');

  return (
    <div style={{ padding: '20px' }}>
      <h1>{t('adminPanel.title')}</h1>
      <p>{t('adminPanel.welcome', { role: roleText })}</p>
      <p>{t('adminPanel.description')}</p>
      
      <div style={{ marginTop: '20px', padding: '15px', background: '#f0f0f0', borderRadius: '8px' }}>
        <h3>{t('adminPanel.statusTitle')}</h3>
        <p>{t('adminPanel.platformBalance')}</p>
        <button onClick={() => navigate('/platform-balance')}>
          {t('adminPanel.toBalanceBtn')}
        </button>
      </div>
    </div>
  );
}