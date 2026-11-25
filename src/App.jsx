// src/App.jsx
import { useState, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Navigation from './components/Navigation';
import ShopPage from './pages/ShopPage';
import ShopsPage from './pages/ShopsPage';
import ChatPage from './pages/ChatPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import CreateShopPage from './pages/CreateShopPage';
import ManageShopsPage from './pages/ManageShopsPage';
import AddProductPage from './pages/AddProductPage';
import EditProductPage from './pages/EditProductPage';
import EditShopPage from './pages/EditShopPage';
import Catalog from './pages/Catalog';
import OrderPage from './pages/OrderPage';
import CheckoutPage from './pages/CheckoutPage';
import MyOrdersPage from './pages/MyOrdersPage';
import SellerOrdersPage from './pages/SellerOrdersPage';
import BalancePage from './pages/BalancePage';
import AdminPanel from './pages/AdminPanel';
import PlatformBalancePage from './pages/PlatformBalancePage';
import FavoritesPage from './pages/FavoritesPage';
import OfferPage from './pages/OfferPage';
import PartnerOfferPage from './pages/PartnerOfferPage';
import PrivacyPage from './pages/PrivacyPage';
import { supabase } from './utils/supabaseClient';

const MAX_SHOPS = 2;

function App() {
  const [user, setUser] = useState(null);
  const [activeShop, setActiveShop] = useState(null);
  const [isSellerMode, setIsSellerMode] = useState(false);
  const [loading, setLoading] = useState(true);

  const mountedRef = useRef(true);
  const syncPromiseRef = useRef(null);
  const lastVisibilitySyncRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;

    const loadUserProfile = async (sessionUser) => {
      if (!sessionUser) {
        if (mountedRef.current) {
          setUser(null);
          setActiveShop(null);
          setIsSellerMode(false);
          setLoading(false);
        }
        return;
      }

      try {
        const userEmail = sessionUser.email;

        const [userRes, shopsRes] = await Promise.all([
          supabase
            .from('users')
            .select('*, role')
            .eq('id', sessionUser.id)
            .maybeSingle(),
          supabase
            .from('shops')
            .select('*')
            .eq('owner_id', sessionUser.id)
            .limit(MAX_SHOPS)
        ]);

        const userData = userRes.data;
        const shopsData = shopsRes.data || [];

        const shopsWithWallets = await Promise.all(
          shopsData.map(async (shop) => {
            const { data: wallet, error: walletError } = await supabase
              .from('shop_wallets')
              .select('*')
              .eq('shop_id', shop.id)
              .maybeSingle();

            return {
              ...shop,
              wallet: !walletError && wallet ? wallet : null
            };
          })
        );

        if (!mountedRef.current) return;

        const assignedRole =
          userEmail === 'abduvahob.fg@gmail.com'
            ? 'admin'
            : (userData?.role || 'user');

        setUser({
          ...(userData || { id: sessionUser.id }),
          email: userEmail,
          role: assignedRole,
          isSeller: shopsWithWallets.length > 0,
          shops: shopsWithWallets
        });

        setActiveShop((prevShop) => {
          if (shopsWithWallets.length === 0) return null;
          if (!prevShop) return shopsWithWallets[0];
          const updatedMatch = shopsWithWallets.find((s) => s.id === prevShop.id);
          return updatedMatch || shopsWithWallets[0];
        });
      } catch (error) {
        console.warn('Ошибка загрузки данных профиля:', error?.message || error);
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };

    const runSynced = (sessionUser) => {
      if (syncPromiseRef.current) {
        return syncPromiseRef.current;
      }
      const promise = loadUserProfile(sessionUser).finally(() => {
        syncPromiseRef.current = null;
      });
      syncPromiseRef.current = promise;
      return promise;
    };

    const init = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) {
          console.warn('Ошибка получения начальной сессии:', error.message);
        }
        await runSynced(session?.user || null);
      } catch (error) {
        console.warn('Ошибка инициализации сессии:', error?.message || error);
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };

    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mountedRef.current) return;

      if (event === 'SIGNED_OUT') {
        await runSynced(null);
        return;
      }

      if (session?.user) {
        await runSynced(session.user);
      } else if (event === 'INITIAL_SESSION') {
        await runSynced(null);
      }
    });

    const handleVisibilityChange = async () => {
      if (document.visibilityState !== 'visible' || !mountedRef.current) return;

      // Защита от частых повторных срабатываний при быстром переключении вкладок
      const now = Date.now();
      if (now - lastVisibilitySyncRef.current < 2000) return;
      lastVisibilitySyncRef.current = now;

      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user && mountedRef.current) {
          await runSynced(session.user);
        }
      } catch (error) {
        console.warn('Ошибка обновления сессии при возврате на вкладку:', error?.message || error);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      subscription?.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleToggleShop = (shop) => setActiveShop(shop);

  const handleAddShop = async (newShop) => {
    try {
      const { data: wallet } = await supabase
        .from('shop_wallets')
        .insert({ shop_id: newShop.id, balance: 0 })
        .select()
        .single();

      setUser((prev) =>
        prev
          ? {
              ...prev,
              shops: [{ ...newShop, wallet }, ...prev.shops].slice(0, MAX_SHOPS),
              isSeller: true
            }
          : prev
      );
      setActiveShop({ ...newShop, wallet });
    } catch (error) {
      console.error('Ошибка при добавлении магазина:', error);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', color: '#802c3d', gap: '15px', backgroundColor: '#fff' }}>
        <div style={{ border: '3px solid #f3f3f3', borderTop: '3px solid #802c3d', borderRadius: '50%', width: '35px', height: '35px', animation: 'spin 1s linear infinite' }}></div>
        <div style={{ fontSize: '1rem', fontWeight: '500' }}>Загрузка приложения...</div>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <Router>
      <AppContent
        user={user}
        activeShop={activeShop}
        isSellerMode={isSellerMode}
        setIsSellerMode={setIsSellerMode}
        handleToggleShop={handleToggleShop}
        handleAddShop={handleAddShop}
      />
    </Router>
  );
}

function AppContent({ user, activeShop, isSellerMode, setIsSellerMode, handleToggleShop, handleAddShop }) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);

  const handleShopSwitch = (shop) => {
    handleToggleShop(shop);
    navigate(`/shops/${shop.id}`);
  };

  const isAdminUser = user?.role === 'admin' || user?.email === 'abduvahob.fg@gmail.com' || user?.role === 'owner';

  const footerTexts = {
    ru: {
      offer: 'Публичная оферта',
      partner: 'Договор для партнёров',
      privacy: 'Политика конфиденциальности',
      rights: '© 2026 Surprise.uz. Все права защищены.'
    },
    uz: {
      offer: 'Ommaviy oferta',
      partner: 'Hamkorlar uchun shartnoma',
      privacy: 'Maxfiylik siyosati',
      rights: '© 2026 Surprise.uz. Barcha huquqlar himoyalangan.'
    },
    en: {
      offer: 'Public Offer',
      partner: 'Partner Agreement',
      privacy: 'Privacy Policy',
      rights: '© 2026 Surprise.uz. All rights reserved.'
    }
  };

  const currentLang = (i18n.language || 'ru').split('-')[0].toLowerCase();
  const fText = footerTexts[currentLang] || footerTexts.ru;

  useEffect(() => {
    if (!user) {
      setTotalUnreadCount(0);
      return;
    }

    let active = true;

    const countUnreadMessages = async () => {
      try {
        let conversationIds = [];
        if (user.isSeller && activeShop) {
          const { data: orders } = await supabase
            .from('orders')
            .select('buyer_id')
            .eq('shop_id', activeShop.id);
          if (orders && orders.length > 0) {
            conversationIds = orders.map((o) => o.buyer_id);
          }
          const { data: directMsgs } = await supabase
            .from('messages')
            .select('conversation_id')
            .eq('recipient_id', user.id);
          if (directMsgs && directMsgs.length > 0) {
            conversationIds = [...conversationIds, ...directMsgs.map((m) => m.conversation_id)];
          }
        } else {
          const { data: orders } = await supabase
            .from('orders')
            .select('shop_id')
            .eq('buyer_id', user.id);
          if (orders && orders.length > 0) {
            conversationIds = orders.map((o) => o.shop_id);
          }
        }
        conversationIds = [...new Set(conversationIds.filter(Boolean))];
        if (!active) return;

        if (conversationIds.length === 0) {
          setTotalUnreadCount(0);
          return;
        }
        const { count } = await supabase
          .from('messages')
          .select('*', { count: 'exact', head: true })
          .in('conversation_id', conversationIds)
          .eq('is_read', false)
          .neq('sender_id', user.id);

        if (active) {
          setTotalUnreadCount(count || 0);
        }
      } catch (err) {
        console.error('Ошибка подсчета непрочитанных:', err);
      }
    };

    countUnreadMessages();

    const channel = supabase
      .channel('unread-messages-counter')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => countUnreadMessages())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, () => countUnreadMessages())
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user, activeShop]);

  return (
    <div className="app" translate="no">
      <Navigation
        user={user}
        activeShop={activeShop}
        onToggleShop={handleShopSwitch}
        isSellerMode={isSellerMode}
        setIsSellerMode={setIsSellerMode}
        unreadMessagesCount={totalUnreadCount}
      />
      <main className="content">
        <Routes>
          <Route path="/" element={<Catalog user={user} />} />
          <Route path="/catalog" element={<Catalog user={user} />} />
          <Route path="/shops" element={<ShopsPage user={user} />} />
          <Route path="/shops/:id" element={<ShopPage user={user} activeShop={activeShop} isSellerMode={isSellerMode} />} />
          <Route path="/offer" element={<OfferPage />} />
          <Route path="/partner-offer" element={<PartnerOfferPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/chat/:conversationId?" element={
            user ? <ChatPage user={user} activeShop={activeShop} isSellerMode={isAdminUser ? false : isSellerMode} /> : <ProtectedRouteNotice />
          } />
          <Route path="/login" element={!user ? <LoginPage /> : <Navigate to="/" />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/create-shop" element={
            user ? <CreateShopPage user={user} onShopCreated={handleAddShop} /> : <ProtectedRouteNotice />
          } />
          <Route path="/manage-shops" element={
            user ? <ManageShopsPage user={user} activeShop={activeShop} onShopSelect={handleShopSwitch} /> : <ProtectedRouteNotice />
          } />
          <Route path="/edit-shop/:id" element={user ? <EditShopPage user={user} /> : <ProtectedRouteNotice />} />
          <Route path="/create-product/:shopId" element={user ? <AddProductPage user={user} /> : <ProtectedRouteNotice />} />
          <Route path="/edit-product/:id" element={user ? <EditProductPage user={user} /> : <ProtectedRouteNotice />} />
          <Route path="/favorites" element={
            user ? <FavoritesPage user={user} /> : <ProtectedRouteNotice />
          } />
          <Route path="/cart" element={
            user && !isSellerMode ? <CheckoutPage user={user} /> : <ProtectedRouteNotice />
          } />
          <Route path="/my-orders" element={
            user && !isSellerMode ? <MyOrdersPage user={user} /> : <ProtectedRouteNotice />
          } />
          <Route path="/order/:id" element={
            user && !isSellerMode ? <OrderPage user={user} /> : <ProtectedRouteNotice />
          } />
          <Route path="/seller-orders" element={
            user && isSellerMode && activeShop ? <SellerOrdersPage user={user} activeShop={activeShop} isSellerMode={isSellerMode} /> : <ProtectedRouteNotice />
          } />
          <Route path="/balance" element={
            user ? <BalancePage user={user} currentRole={isSellerMode ? 'seller' : 'buyer'} currentShopId={activeShop?.id} /> : <ProtectedRouteNotice />
          } />
          <Route path="/admin" element={
            isAdminUser
              ? <AdminPanel user={user} />
              : <Navigate to="/" />
          } />
          <Route path="/platform-balance" element={
            isAdminUser
              ? <PlatformBalancePage />
              : <Navigate to="/" />
          } />
          <Route path="/auth/v1/callback" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer" style={{ textAlign: 'center', padding: '24px 20px', color: '#666', borderTop: '1px solid #eaeaea', marginTop: '40px', backgroundColor: '#faf9f9' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', flexWrap: 'wrap', marginBottom: '12px', fontSize: '0.9rem' }}>
          <Link to="/offer" style={{ color: '#802c3d', textDecoration: 'none', fontWeight: '500' }}>
            {fText.offer}
          </Link>
          <span style={{ color: '#ccc' }}>•</span>
          <Link to="/partner-offer" style={{ color: '#802c3d', textDecoration: 'none', fontWeight: '500' }}>
            {fText.partner}
          </Link>
          <span style={{ color: '#ccc' }}>•</span>
          <Link to="/privacy" style={{ color: '#802c3d', textDecoration: 'none', fontWeight: '500' }}>
            {fText.privacy}
          </Link>
        </div>
        <p style={{ margin: 0, fontSize: '0.85rem', color: '#777' }}>{fText.rights}</p>
      </footer>
    </div>
  );
}

function ProtectedRouteNotice() {
  return <Navigate to="/login" replace />;
}

export default App;
```[cite: 15]

### Следующий шаг: прикрепите `src/pages/ShopsPage.jsx`

Сам `Shops load timeout` и `Повторная попытка загрузки магазинов` находятся внутри `ShopsPage.jsx`[cite: 11, 12]. Пришлите код `src/pages/ShopsPage.jsx` — уберём этот жёсткий таймаут и дублирующие ретраи при переходе/возврате на вкладку, чтобы список магазинов загружался стабильно.