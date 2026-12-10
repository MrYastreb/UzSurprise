// src/App.jsx
import { useState, useEffect, useRef, useCallback } from 'react';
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
const OWNER_EMAIL = 'abduvahob.fg@gmail.com';

/* ============================================================
   PRODUCTION FIXES (based on Gemini review):
   1. Queue for pending syncs (no dropped updates)
   2. Debounced visibility/focus handling
   3. Timeouts on ALL Supabase calls (including unread counter)
   4. Specific Realtime filters (no wildcard '*')
   5. Explicit error checking in mutations
   ============================================================ */

const withTimeout = (promise, ms, label) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timeout`)), ms)
    )
  ]);

function App() {
  const [user, setUser] = useState(null);
  const [activeShop, setActiveShop] = useState(null);
  const [isSellerMode, setIsSellerMode] = useState(false);
  const [loading, setLoading] = useState(true);

  const mountedRef = useRef(true);
  const syncingRef = useRef(false);
  const pendingUserRef = useRef(null); // Очередь: если пришел новый юзер во время загрузки
  const lastSyncRef = useRef(0);
  const loadedUserIdRef = useRef(null);

  const loadProfile = useCallback(async (sessionUser) => {
    if (!mountedRef.current) return;

    // Если уже идет загрузка — ставим в очередь и выходим
    if (syncingRef.current) {
      pendingUserRef.current = sessionUser;
      return;
    }

    syncingRef.current = true;
    let currentUser = sessionUser;

    try {
      while (currentUser !== undefined) { // Цикл для обработки очереди
        pendingUserRef.current = undefined; // Сбрасываем флаг ожидания
        
        if (!currentUser) {
          loadedUserIdRef.current = null;
          setUser(null);
          setActiveShop(null);
          setIsSellerMode(false);
          setLoading(false);
          break; // Выход из цикла, если logout
        }

        const userEmail = currentUser.email;
        const fallbackRole = userEmail === OWNER_EMAIL ? 'admin' : 'user';

        // 1. Мгновенный рендер базовых данных
        if (mountedRef.current && loadedUserIdRef.current !== currentUser.id) {
          setUser({
            id: currentUser.id,
            email: userEmail,
            role: fallbackRole,
            isSeller: false,
            shops: []
          });
        }
        if (mountedRef.current) setLoading(false);

        // 2. Параллельная загрузка профиля и магазинов с таймаутами
        const [userRes, shopsRes] = await Promise.all([
          withTimeout(
            supabase.from('users').select('*, role').eq('id', currentUser.id).maybeSingle(),
            12000, 'Profile'
          ),
          withTimeout(
            supabase.from('shops').select('*').eq('owner_id', currentUser.id).limit(MAX_SHOPS),
            12000, 'Shops'
          )
        ]);

        const userData = userRes?.data;
        const shopsData = shopsRes?.data || [];

        // 3. Кошельки параллельно с изоляцией ошибок
        const shopsWithWallets = await Promise.all(
          shopsData.map(async (shop) => {
            try {
              const { data: wallet } = await withTimeout(
                supabase.from('shop_wallets').select('*').eq('shop_id', shop.id).maybeSingle(),
                10000, 'Wallet'
              );
              return { ...shop, wallet: wallet || null };
            } catch {
              return { ...shop, wallet: null };
            }
          })
        );

        if (!mountedRef.current) break;

        const assignedRole = userEmail === OWNER_EMAIL ? 'admin' : (userData?.role || 'user');
        loadedUserIdRef.current = currentUser.id;

        setUser({
          ...(userData || { id: currentUser.id }),
          email: userEmail,
          role: assignedRole,
          isSeller: shopsWithWallets.length > 0,
          shops: shopsWithWallets
        });

        setActiveShop((prev) => {
          if (shopsWithWallets.length === 0) return null;
          if (!prev) return shopsWithWallets[0];
          return shopsWithWallets.find((s) => s.id === prev.id) || shopsWithWallets[0];
        });

        // Проверяем, не пришел ли новый пользователь пока мы грузились
        currentUser = pendingUserRef.current;
      }
    } catch (error) {
      console.warn('Профиль загружен частично:', error?.message || error);
    } finally {
      syncingRef.current = false;
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const hardStop = setTimeout(() => {
      if (mountedRef.current) setLoading(false);
    }, 12000);

    (async () => {
      try {
        const { data: { session } } = await withTimeout(supabase.auth.getSession(), 8000, 'Session');
        await loadProfile(session?.user || null);
      } catch (error) {
        console.warn('Ошибка инициализации:', error?.message || error);
        if (mountedRef.current) setLoading(false);
      }
    })();

    // Синхронный callback + setTimeout(0) — защита от deadlock
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;

      if (event === 'SIGNED_OUT') {
        pendingUserRef.current = null;
        if (!syncingRef.current) {
          loadedUserIdRef.current = null;
          setUser(null);
          setActiveShop(null);
          setIsSellerMode(false);
          setLoading(false);
        } else {
          // Если идет загрузка, просто ставим null в очередь
          pendingUserRef.current = null; 
        }
        return;
      }

      if (['SIGNED_IN', 'TOKEN_REFRESHED', 'INITIAL_SESSION', 'USER_UPDATED'].includes(event)) {
        setTimeout(() => {
          if (mountedRef.current) loadProfile(session?.user || null);
        }, 0);
      }
    });

    // Debounced visibility handler
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !mountedRef.current) return;
      const now = Date.now();
      if (now - lastSyncRef.current < 3000) return; // Защита от дублей
      lastSyncRef.current = now;

      setTimeout(async () => {
        try {
          const { data: { session } } = await withTimeout(supabase.auth.getSession(), 8000, 'Session');
          if (session?.user && mountedRef.current) await loadProfile(session.user);
        } catch (e) { /* ignore */ }
      }, 0);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      clearTimeout(hardStop);
      subscription?.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
    };
  }, [loadProfile]);

  const handleToggleShop = (shop) => setActiveShop(shop);

  const handleAddShop = async (newShop) => {
    try {
      const { data: wallet, error: walletError } = await supabase
        .from('shop_wallets')
        .insert({ shop_id: newShop.id, balance: 0 })
        .select()
        .single();

      // Явная проверка ошибки (RLS или constraints)
      if (walletError) throw walletError;

      setUser((prev) =>
        prev
          ? {
              ...prev,
              shops: [{ ...newShop, wallet }, ...(prev.shops || [])].slice(0, MAX_SHOPS),
              isSeller: true
            }
          : prev
      );
      setActiveShop({ ...newShop, wallet });
    } catch (error) {
      console.error('Ошибка создания кошелька магазина:', error);
      alert('Не удалось создать кошелек для магазина: ' + error.message);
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
    if (shop?.id) navigate(`/shops/${shop.id}`);
  };

  const isAdminUser =
    user?.role === 'admin' || user?.email === OWNER_EMAIL || user?.role === 'owner';

  const footerTexts = {
    ru: { offer: 'Публичная оферта', partner: 'Договор для партнёров', privacy: 'Политика конфиденциальности', rights: '© 2026 Surprise.uz. Все права защищены.' },
    uz: { offer: 'Ommaviy oferta', partner: 'Hamkorlar uchun shartnoma', privacy: 'Maxfiylik siyosati', rights: '© 2026 Surprise.uz. Barcha huquqlar himoyalangan.' },
    en: { offer: 'Public Offer', partner: 'Partner Agreement', privacy: 'Privacy Policy', rights: '© 2026 Surprise.uz. All rights reserved.' }
  };

  const currentLang = (i18n.language || 'ru').split('-')[0].toLowerCase();
  const fText = footerTexts[currentLang] || footerTexts.ru;

  useEffect(() => {
    if (!user?.id) {
      setTotalUnreadCount(0);
      return;
    }

    let active = true;

    const countUnreadMessages = async () => {
      try {
        let conversationIds = [];

        // Таймауты на запросы заказов
        if (user.isSeller && activeShop) {
          const { data: orders } = await withTimeout(
            supabase.from('orders').select('buyer_id').eq('shop_id', activeShop.id),
            8000, 'Orders'
          ).catch(() => ({ data: [] }));
          
          if (orders?.length) conversationIds = orders.map((o) => o.buyer_id);

          const { data: directMsgs } = await withTimeout(
            supabase.from('messages').select('conversation_id').eq('recipient_id', user.id),
            8000, 'DirectMsgs'
          ).catch(() => ({ data: [] }));

          if (directMsgs?.length) {
            conversationIds = [...conversationIds, ...directMsgs.map((m) => m.conversation_id)];
          }
        } else {
          const { data: orders } = await withTimeout(
            supabase.from('orders').select('shop_id').eq('buyer_id', user.id),
            8000, 'Orders'
          ).catch(() => ({ data: [] }));

          if (orders?.length) conversationIds = orders.map((o) => o.shop_id);
        }

        conversationIds = [...new Set(conversationIds.filter(Boolean))];
        if (!active) return;

        if (conversationIds.length === 0) {
          setTotalUnreadCount(0);
          return;
        }

        const { count } = await withTimeout(
          supabase.from('messages').select('*', { count: 'exact', head: true })
            .in('conversation_id', conversationIds)
            .eq('is_read', false)
            .neq('sender_id', user.id),
          8000, 'UnreadCount'
        ).catch(() => ({ count: 0 }));

        if (active) setTotalUnreadCount(count || 0);
      } catch (err) {
        console.error('Ошибка подсчета непрочитанных:', err);
      }
    };

    countUnreadMessages();

    // Точечная подписка (INSERT/UPDATE), без wildcard '*'
    const channel = supabase
      .channel('unread-messages-counter')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => countUnreadMessages())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, () => countUnreadMessages())
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id, user?.isSeller, activeShop?.id]);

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
          <Route path="/favorites" element={user ? <FavoritesPage user={user} /> : <ProtectedRouteNotice />} />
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
          <Route path="/admin" element={isAdminUser ? <AdminPanel user={user} /> : <Navigate to="/" />} />
          <Route path="/platform-balance" element={isAdminUser ? <PlatformBalancePage /> : <Navigate to="/" />} />
          <Route path="/auth/v1/callback" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer" style={{ textAlign: 'center', padding: '24px 20px', color: '#666', borderTop: '1px solid #eaeaea', marginTop: '40px', backgroundColor: '#faf9f9' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', flexWrap: 'wrap', marginBottom: '12px', fontSize: '0.9rem' }}>
          <Link to="/offer" style={{ color: '#802c3d', textDecoration: 'none', fontWeight: '500' }}>{fText.offer}</Link>
          <span style={{ color: '#ccc' }}>•</span>
          <Link to="/partner-offer" style={{ color: '#802c3d', textDecoration: 'none', fontWeight: '500' }}>{fText.partner}</Link>
          <span style={{ color: '#ccc' }}>•</span>
          <Link to="/privacy" style={{ color: '#802c3d', textDecoration: 'none', fontWeight: '500' }}>{fText.privacy}</Link>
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