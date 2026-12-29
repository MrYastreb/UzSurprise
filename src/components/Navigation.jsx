// src/components/Navigation.jsx
import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import LanguageSwitcher from './LanguageSwitcher';

// Иконка «Назад» (возврат ↩)
function BackIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" />
    </svg>
  );
}

// Иконка «Поделиться» (три соединённые точки)
function ShareIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.6 10.5 15.4 6.5" />
      <path d="M8.6 13.5 15.4 17.5" />
    </svg>
  );
}

export default function Navigation({ activeShop, onToggleShop, isSellerMode, setIsSellerMode, unreadMessagesCount = 0 }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [showShopSelector, setShowShopSelector] = useState(false);
  const [logoutError, setLogoutError] = useState(null);
  const [shareToast, setShareToast] = useState(null);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  const isAdminUser = user?.role === 'owner' || user?.role === 'admin' || user?.email === 'abduvahob.fg@gmail.com';
  const isAdminPage = location.pathname === '/admin' || location.pathname === '/platform-balance' || (location.pathname.startsWith('/chat') && isAdminUser);
  const currentActiveRole = isAdminPage ? 'admin' : (isSellerMode ? 'seller' : 'buyer');
  const isShopsActive = location.pathname === '/shops' || location.pathname === '/manage-shops';
  const isCatalogActive = location.pathname === '/' || location.pathname === '/catalog';
  const isFavoritesActive = location.pathname === '/favorites';
  const isCartActive = location.pathname === '/cart';
  const isChatActive = location.pathname.startsWith('/chat');
  const isOrdersActive = location.pathname === '/my-orders';
  const isSellerOrdersActive = location.pathname === '/seller-orders';
  const activeBg = '#f5e6e8';
  const activeColor = '#802c3d';

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (showShopSelector) {
      const timer = setTimeout(() => setShowShopSelector(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [showShopSelector]);

  const handleShopSelectorClick = (e) => {
    e.stopPropagation();
    setShowShopSelector(!showShopSelector);
  };

  const handleShopSelect = (shop) => {
    if (onToggleShop) onToggleShop(shop);
    setShowShopSelector(false);
  };

  const handleLogout = async () => {
    try {
      setLogoutError(null);
      await logout();
    } catch (err) {
      console.error('Unexpected error during logout:', err);
    } finally {
      window.location.replace('/login');
    }
  };

  // «Назад»: внутри приложения; на главной — в каталог, без выхода наружу
  const handleBack = () => {
    if (location.pathname === '/' || location.pathname === '/catalog') {
      navigate('/catalog');
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  // «Поделиться»: native share → clipboard → новая вкладка; видимый тост
  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Surprise.uz',
          text: t('nav.shareText', 'Лучшие цветы и подарки с прямой доставкой!'),
          url
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareToast(t('nav.linkCopied', 'Ссылка скопирована в буфер обмена!'));
    } catch {
      window.open(url, '_blank');
      setShareToast(t('nav.openedNewTab', 'Открыто в новой вкладке'));
    }
    setTimeout(() => setShareToast(null), 2500);
  };

  // МОБИЛЬНАЯ ВЕРСИЯ
  if (isMobile) {
    return (
      <nav className="navigation" style={{
        backgroundColor: 'white',
        boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
        padding: '10px 0',
        position: 'sticky',
        top: 0,
        zIndex: 1000
      }}>
        <div style={{
          maxWidth: '100%',
          margin: '0 auto',
          padding: '0 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}>
          {/* Верхняя строка: Назад (↩), Логотип, Поделиться (share-узлы) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 5px' }}>
            <button
              type="button"
              onClick={handleBack}
              aria-label={t('common.back', 'Назад')}
              title={t('common.back', 'Назад')}
              style={{
                background: '#e3f2fd',
                border: 'none',
                borderRadius: '10px',
                cursor: 'pointer',
                color: '#1976d2',
                padding: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '40px',
                minHeight: '40px',
                transition: 'transform .12s ease, background .12s ease'
              }}
              onMouseDown={(e) => { e.currentTarget.style.transform = 'scale(0.92)'; }}
              onMouseUp={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
            >
              <BackIcon />
            </button>

            <Link to="/" style={{
              textDecoration: 'none',
              color: '#802c3d',
              fontSize: '1.4rem',
              fontWeight: 'bold',
              textAlign: 'center'
            }}>
              Surprise
            </Link>

            <button
              type="button"
              onClick={handleShare}
              aria-label={t('common.share', 'Поделиться')}
              title={t('common.share', 'Поделиться')}
              style={{
                background: '#f5e6e8',
                border: 'none',
                borderRadius: '10px',
                cursor: 'pointer',
                color: '#802c3d',
                padding: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '40px',
                minHeight: '40px',
                transition: 'transform .12s ease, background .12s ease'
              }}
              onMouseDown={(e) => { e.currentTarget.style.transform = 'scale(0.92)'; }}
              onMouseUp={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
            >
              <ShareIcon />
            </button>
          </div>

          {shareToast && (
            <div style={{
              backgroundColor: '#e8f5e9',
              color: '#1b5e20',
              border: '1px solid #a5d6a7',
              borderRadius: '8px',
              padding: '8px 12px',
              fontSize: '0.85rem',
              textAlign: 'center'
            }}>
              {shareToast}
            </div>
          )}

          {user && (
            <div style={{
              display: 'flex',
              backgroundColor: '#f8f5f5',
              borderRadius: '25px',
              padding: '4px',
              border: '1px solid #eae0e0',
              width: '100%',
              gap: '4px'
            }}>
              {isAdminUser && (
                <button
                  onClick={() => navigate('/admin')}
                  style={{
                    flex: 1,
                    padding: '10px 8px',
                    border: 'none',
                    borderRadius: '20px',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    backgroundColor: currentActiveRole === 'admin' ? '#d32f2f' : 'transparent',
                    color: currentActiveRole === 'admin' ? 'white' : '#333',
                    boxShadow: currentActiveRole === 'admin' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  👑 Админ
                </button>
              )}
              <button
                onClick={() => {
                  setIsSellerMode(false);
                  navigate('/shops');
                }}
                style={{
                  flex: 1,
                  padding: '10px 8px',
                  border: 'none',
                  borderRadius: '20px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  backgroundColor: currentActiveRole === 'buyer' ? '#802c3d' : 'transparent',
                  color: currentActiveRole === 'buyer' ? 'white' : '#333',
                  boxShadow: currentActiveRole === 'buyer' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none',
                  transition: 'all 0.2s'
                }}
              >
                {t('nav.buyer')}
              </button>
              <button
                onClick={() => {
                  setIsSellerMode(true);
                  navigate('/manage-shops');
                }}
                style={{
                  flex: 1,
                  padding: '10px 8px',
                  border: 'none',
                  borderRadius: '20px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  backgroundColor: currentActiveRole === 'seller' ? '#4caf50' : 'transparent',
                  color: currentActiveRole === 'seller' ? 'white' : '#333',
                  boxShadow: currentActiveRole === 'seller' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none',
                  transition: 'all 0.2s'
                }}
              >
                {t('nav.seller')}
              </button>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '5px' }}>
            <LanguageSwitcher />
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'stretch' }}>
            <Link
              to={isSellerMode ? "/manage-shops" : "/shops"}
              style={{
                flex: 2,
                backgroundColor: isShopsActive ? activeBg : '#f8f5f5',
                color: isShopsActive ? activeColor : '#333',
                fontWeight: isShopsActive ? 'bold' : '500',
                border: 'none',
                padding: '12px 8px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontSize: '0.85rem',
                textAlign: 'center',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px'
              }}
            >
              {isSellerMode ? t('nav.myShops') : t('nav.shops')}
            </Link>
            {user ? (
              <>
                <Link to="/balance"
                  style={{
                    flex: 1,
                    textDecoration: 'none',
                    backgroundColor: '#fff8f0',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.5rem',
                    minHeight: '44px'
                  }}>
                  💰
                </Link>
                <button onClick={handleLogout}
                  style={{
                    flex: 1,
                    backgroundColor: '#802c3d',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    fontWeight: '600',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    padding: '12px 8px'
                  }}>
                  {t('nav.logout')}
                </button>
              </>
            ) : (
              <Link to="/login"
                style={{
                  flex: 2,
                  backgroundColor: '#802c3d',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textDecoration: 'none',
                  minHeight: '44px',
                  padding: '12px 8px'
                }}>
                {t('nav.login')}
              </Link>
            )}
          </div>

          {!isAdminPage && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {!isSellerMode ? (
                <>
                  <Link to="/catalog" style={{
                    flex: 1,
                    backgroundColor: isCatalogActive ? activeBg : '#f8f5f5',
                    color: isCatalogActive ? activeColor : '#333',
                    fontWeight: isCatalogActive ? 'bold' : '500',
                    border: 'none',
                    padding: '12px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    textAlign: 'center',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px'
                  }}>
                    {t('nav.catalog')}
                  </Link>
                  {user && (
                    <Link to="/favorites" style={{
                      flex: 1,
                      backgroundColor: isFavoritesActive ? activeBg : '#fdf2f2',
                      color: isFavoritesActive ? activeColor : '#802c3d',
                      fontWeight: isFavoritesActive ? 'bold' : '500',
                      border: 'none',
                      padding: '12px 8px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      textAlign: 'center',
                      textDecoration: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px'
                    }}>
                      ❤️
                    </Link>
                  )}
                  <Link to="/cart" style={{
                    flex: 1,
                    backgroundColor: isCartActive ? activeBg : '#f8f5f5',
                    color: isCartActive ? activeColor : '#333',
                    fontWeight: isCartActive ? 'bold' : '500',
                    border: 'none',
                    padding: '12px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    textAlign: 'center',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px'
                  }}>
                    {t('nav.cart')}
                  </Link>
                  <Link to="/chat" style={{
                    flex: 1,
                    backgroundColor: isChatActive ? activeBg : '#f8f5f5',
                    color: isChatActive ? activeColor : '#333',
                    fontWeight: isChatActive ? 'bold' : '500',
                    border: 'none',
                    padding: '12px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    textAlign: 'center',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    position: 'relative',
                    overflow: 'visible'
                  }}>
                    {t('nav.chat')}
                    {unreadMessagesCount > 0 && (
                      <span style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        backgroundColor: '#802c3d',
                        color: 'white',
                        borderRadius: '10px',
                        padding: '1px 5px',
                        fontSize: '0.65rem',
                        fontWeight: 'bold',
                        minWidth: '16px',
                        textAlign: 'center',
                        zIndex: 10
                      }}>
                        {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                      </span>
                    )}
                  </Link>
                  <Link to="/my-orders" style={{
                    flex: 1,
                    backgroundColor: isOrdersActive ? activeBg : '#f8f5f5',
                    color: isOrdersActive ? activeColor : '#333',
                    fontWeight: isOrdersActive ? 'bold' : '500',
                    border: 'none',
                    padding: '12px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    textAlign: 'center',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    position: 'relative',
                    overflow: 'visible'
                  }}>
                    {t('nav.myOrders')}
                    {unreadMessagesCount > 0 && (
                      <span style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        backgroundColor: '#802c3d',
                        color: 'white',
                        borderRadius: '10px',
                        padding: '1px 5px',
                        fontSize: '0.65rem',
                        fontWeight: 'bold',
                        minWidth: '16px',
                        textAlign: 'center',
                        zIndex: 10
                      }}>
                        {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                      </span>
                    )}
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/chat" style={{
                    flex: 1,
                    backgroundColor: isChatActive ? activeBg : '#f8f5f5',
                    color: isChatActive ? activeColor : '#333',
                    fontWeight: isChatActive ? 'bold' : '500',
                    border: 'none',
                    padding: '12px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    textAlign: 'center',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    position: 'relative',
                    overflow: 'visible'
                  }}>
                    {t('nav.chat')}
                    {unreadMessagesCount > 0 && (
                      <span style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        backgroundColor: '#802c3d',
                        color: 'white',
                        borderRadius: '10px',
                        padding: '1px 5px',
                        fontSize: '0.65rem',
                        fontWeight: 'bold',
                        minWidth: '16px',
                        textAlign: 'center',
                        zIndex: 10
                      }}>
                        {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                      </span>
                    )}
                  </Link>
                  <Link to="/seller-orders" style={{
                    flex: 1,
                    backgroundColor: isSellerOrdersActive ? activeBg : '#f8f5f5',
                    color: isSellerOrdersActive ? activeColor : '#333',
                    fontWeight: isSellerOrdersActive ? 'bold' : '500',
                    border: 'none',
                    padding: '12px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    textAlign: 'center',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    position: 'relative',
                    overflow: 'visible'
                  }}>
                    {t('nav.sellerOrders')}
                    {unreadMessagesCount > 0 && (
                      <span style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        backgroundColor: '#802c3d',
                        color: 'white',
                        borderRadius: '10px',
                        padding: '1px 5px',
                        fontSize: '0.65rem',
                        fontWeight: 'bold',
                        minWidth: '16px',
                        textAlign: 'center',
                        zIndex: 10
                      }}>
                        {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                      </span>
                    )}
                  </Link>
                  {user && user.isSeller && !isAdminPage && (
                    <div style={{ position: 'relative', flex: 1 }}>
                      <button
                        onClick={handleShopSelectorClick}
                        style={{
                          width: '100%',
                          height: '100%',
                          minHeight: '44px',
                          backgroundColor: '#f8f5f5',
                          color: '#333',
                          border: 'none',
                          padding: '12px 8px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          fontSize: '0.85rem',
                          fontWeight: '500',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '3px'
                        }}
                      >
                        {activeShop ? (activeShop.name.length > 12 ? activeShop.name.substring(0, 12) + '...' : activeShop.name) : 'Магазин'}
                        <span style={{ transform: showShopSelector ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', fontSize: '0.7rem' }}>▼</span>
                      </button>
                      {showShopSelector && user.shops && user.shops.length > 0 && (
                        <div style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          backgroundColor: 'white',
                          border: '1px solid #ddd',
                          borderRadius: '8px',
                          boxShadow: '0 2px 10px rgba(0,0,0,0.1)',
                          marginTop: '5px',
                          zIndex: 1001
                        }}>
                          {user.shops.map(shop => (
                            <div
                              key={shop.id}
                              onClick={() => handleShopSelect(shop)}
                              style={{
                                padding: '12px 15px',
                                cursor: 'pointer',
                                backgroundColor: activeShop?.id === shop.id ? '#f8f5f5' : 'white',
                                borderBottom: '1px solid #eee',
                                fontSize: '0.9rem'
                              }}
                            >
                              {shop.name}
                              {activeShop?.id === shop.id && <span style={{ color: '#802c3d', marginLeft: '10px' }}>✓</span>}
                            </div>
                          ))}
                          <div
                            onClick={() => navigate('/create-shop')}
                            style={{
                              padding: '12px 15px',
                              cursor: 'pointer',
                              color: '#802c3d',
                              fontWeight: 'bold',
                              textAlign: 'center',
                              borderTop: '2px solid #eee',
                              fontSize: '0.9rem'
                            }}
                          >
                            + Добавить магазин
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {logoutError && (
            <div style={{
              backgroundColor: '#ffdddd',
              color: 'red',
              padding: '10px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              textAlign: 'center'
            }}>
              {logoutError}
            </div>
          )}
        </div>
      </nav>
    );
  }

  // ДЕСКТОПНАЯ ВЕРСИЯ
  return (
    <nav className="navigation" style={{
      backgroundColor: 'white',
      boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
      padding: '15px 0',
      position: 'sticky',
      top: 0,
      zIndex: 1000
    }}>
      <div className="container" style={{
        maxWidth: '1200px',
        margin: '0 auto',
        padding: '0 20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '15px'
      }}>
        <Link to="/" style={{
          textDecoration: 'none',
          color: '#802c3d',
          fontSize: '1.5rem',
          fontWeight: 'bold'
        }}>
          Surprise
        </Link>

        <div className="nav-links" style={{
          display: 'flex',
          gap: '20px',
          alignItems: 'center',
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          flex: '1',
          minWidth: '0'
        }}>
          {!isAdminPage && (
            <>
              <Link
                to={isSellerMode ? "/manage-shops" : "/shops"}
                style={{
                  textDecoration: 'none',
                  color: isShopsActive ? activeColor : '#333',
                  fontWeight: isShopsActive ? 'bold' : 500,
                  whiteSpace: 'nowrap',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  backgroundColor: isShopsActive ? activeBg : 'transparent'
                }}
              >
                {isSellerMode ? t('nav.myShops') : t('nav.shops')}
              </Link>
              {!isSellerMode && (
                <Link to="/catalog" style={{
                  textDecoration: 'none',
                  color: isCatalogActive ? activeColor : '#333',
                  fontWeight: isCatalogActive ? 'bold' : 500,
                  whiteSpace: 'nowrap',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  backgroundColor: isCatalogActive ? activeBg : 'transparent'
                }}>
                  {t('nav.catalog')}
                </Link>
              )}
              {user && !isSellerMode && (
                <Link to="/favorites" style={{
                  textDecoration: 'none',
                  color: isFavoritesActive ? activeColor : '#666',
                  fontWeight: isFavoritesActive ? 'bold' : 500,
                  whiteSpace: 'nowrap',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  backgroundColor: isFavoritesActive ? activeBg : 'transparent'
                }}>
                  ❤️ {t('nav.favorites') || 'Избранное'}
                </Link>
              )}
              <Link to="/chat" style={{
                textDecoration: 'none',
                color: isChatActive ? activeColor : '#333',
                fontWeight: isChatActive ? 'bold' : 500,
                whiteSpace: 'nowrap',
                position: 'relative',
                display: 'inline-block',
                padding: '4px 8px',
                borderRadius: '4px',
                backgroundColor: isChatActive ? activeBg : 'transparent'
              }}>
                {t('nav.chat')}
                {unreadMessagesCount > 0 && (
                  <span style={{
                    position: 'absolute',
                    top: '-8px',
                    right: '-12px',
                    backgroundColor: '#802c3d',
                    color: 'white',
                    borderRadius: '10px',
                    padding: '1px 5px',
                    fontSize: '0.65rem',
                    fontWeight: 'bold',
                    minWidth: '16px',
                    textAlign: 'center',
                    zIndex: 10
                  }}>
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                  </span>
                )}
              </Link>
              {!isSellerMode && (
                <Link to="/cart" style={{
                  textDecoration: 'none',
                  color: isCartActive ? activeColor : '#333',
                  fontWeight: isCartActive ? 'bold' : 500,
                  whiteSpace: 'nowrap',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  backgroundColor: isCartActive ? activeBg : 'transparent'
                }}>
                  {t('nav.cart')}
                </Link>
              )}
              {!isSellerMode && (
                <Link to="/my-orders" style={{
                  textDecoration: 'none',
                  color: isOrdersActive ? activeColor : '#333',
                  fontWeight: isOrdersActive ? 'bold' : 500,
                  whiteSpace: 'nowrap',
                  position: 'relative',
                  display: 'inline-block',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  backgroundColor: isOrdersActive ? activeBg : 'transparent'
                }}>
                  {t('nav.myOrders')}
                  {unreadMessagesCount > 0 && (
                    <span style={{
                      position: 'absolute',
                      top: '-8px',
                      right: '-12px',
                      backgroundColor: '#802c3d',
                      color: 'white',
                      borderRadius: '10px',
                      padding: '1px 5px',
                      fontSize: '0.65rem',
                      fontWeight: 'bold',
                      minWidth: '16px',
                      textAlign: 'center',
                      zIndex: 10
                    }}>
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  )}
                </Link>
              )}
              {isSellerMode && (
                <Link to="/seller-orders" style={{
                  textDecoration: 'none',
                  color: isSellerOrdersActive ? activeColor : '#333',
                  fontWeight: isSellerOrdersActive ? 'bold' : 500,
                  whiteSpace: 'nowrap',
                  position: 'relative',
                  display: 'inline-block',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  backgroundColor: isSellerOrdersActive ? activeBg : 'transparent'
                }}>
                  {t('nav.sellerOrders')}
                  {unreadMessagesCount > 0 && (
                    <span style={{
                      position: 'absolute',
                      top: '-8px',
                      right: '-12px',
                      backgroundColor: '#802c3d',
                      color: 'white',
                      borderRadius: '10px',
                      padding: '1px 5px',
                      fontSize: '0.65rem',
                      fontWeight: 'bold',
                      minWidth: '16px',
                      textAlign: 'center',
                      zIndex: 10
                    }}>
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  )}
                </Link>
              )}
            </>
          )}
          {user && user.isSeller && isSellerMode && !isAdminPage && (
            <div style={{ position: 'relative' }}>
              <button
                onClick={handleShopSelectorClick}
                style={{
                  backgroundColor: '#f8f5f5',
                  color: '#333',
                  border: 'none',
                  padding: '6px 10px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  whiteSpace: 'nowrap'
                }}
              >
                {activeShop ? activeShop.name : 'Выберите магазин'}
                <span style={{ transform: showShopSelector ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>▼</span>
              </button>
              {showShopSelector && user.shops && user.shops.length > 0 && (
                <div style={{
                  position: 'absolute', top: '100%', right: '0', backgroundColor: 'white',
                  border: '1px solid #ddd', borderRadius: '4px', boxShadow: '0 2px 10px rgba(0,0,0,0.1)',
                  marginTop: '5px', zIndex: 1001, minWidth: '200px'
                }}>
                  {user.shops.map(shop => (
                    <div key={shop.id} onClick={() => handleShopSelect(shop)} style={{ padding: '10px 15px', cursor: 'pointer', backgroundColor: activeShop?.id === shop.id ? '#f8f5f5' : 'white' }}>
                      <span>{shop.name}</span>
                      {activeShop?.id === shop.id && <span style={{ color: '#802c3d' }}>✓</span>}
                    </div>
                  ))}
                  <div onClick={() => navigate('/create-shop')} style={{ padding: '10px 15px', cursor: 'pointer', borderTop: '1px solid #eee', color: '#802c3d', fontWeight: 'bold', display: 'flex', justifyContent: 'center' }}>
                    + Добавить магазин
                  </div>
                </div>
              )}
            </div>
          )}
          {/* Переключатель ролей (Админ / Покупатель / Продавец) */}
          {user && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              backgroundColor: '#f8f5f5',
              borderRadius: '25px',
              padding: '4px',
              border: '1px solid #eae0e0',
              whiteSpace: 'nowrap',
              gap: '4px'
            }}>
              {isAdminUser && (
                <button
                  onClick={() => navigate('/admin')}
                  style={{
                    padding: '6px 10px',
                    border: 'none',
                    borderRadius: '20px',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    backgroundColor: currentActiveRole === 'admin' ? '#d32f2f' : 'transparent',
                    color: currentActiveRole === 'admin' ? 'white' : '#333',
                    boxShadow: currentActiveRole === 'admin' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  👑 Админ
                </button>
              )}
              <button
                onClick={() => {
                  setIsSellerMode(false);
                  navigate('/shops');
                }}
                style={{
                  padding: '6px 12px',
                  border: 'none',
                  borderRadius: '20px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  backgroundColor: currentActiveRole === 'buyer' ? '#802c3d' : 'transparent',
                  color: currentActiveRole === 'buyer' ? 'white' : '#333',
                  boxShadow: currentActiveRole === 'buyer' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none',
                  transition: 'all 0.2s'
                }}
              >
                {t('nav.buyer')}
              </button>
              <button
                onClick={() => {
                  setIsSellerMode(true);
                  navigate('/manage-shops');
                }}
                style={{
                  padding: '6px 12px',
                  border: 'none',
                  borderRadius: '20px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  backgroundColor: currentActiveRole === 'seller' ? '#4caf50' : 'transparent',
                  color: currentActiveRole === 'seller' ? 'white' : '#333',
                  boxShadow: currentActiveRole === 'seller' ? '0 2px 4px rgba(0,0,0,0.1)' : 'none',
                  transition: 'all 0.2s'
                }}
              >
                {t('nav.seller')}
              </button>
            </div>
          )}
          <LanguageSwitcher />
          {user && (
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginLeft: '10px' }}>
              <Link to="/balance"
                style={{ textDecoration: 'none', fontSize: '1.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '5px', borderRadius: '50%', backgroundColor: '#fff8f0', width: '45px', height: '45px', flexShrink: 0 }}>
                💰
              </Link>
              <button onClick={handleLogout} style={{ backgroundColor: '#802c3d', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '600', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                {t('nav.logout')}
              </button>
            </div>
          )}
          {!user && (
            <Link to="/login" style={{ backgroundColor: '#802c3d', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '8px', textDecoration: 'none', fontSize: '0.9rem', whiteSpace: 'nowrap', cursor: 'pointer', fontWeight: '600' }}>
              {t('nav.login')}
            </Link>
          )}
          {logoutError && (
            <div style={{ position: 'fixed', top: '20px', right: '20px', backgroundColor: '#ffdddd', color: 'red', padding: '10px 15px', borderRadius: '4px', zIndex: 1000, boxShadow: '0 2px 10px rgba(0,0,0,0.1)' }}>
              {logoutError}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}