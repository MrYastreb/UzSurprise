// src/App.jsx
import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import Navigation from './components/Navigation';
import HomePage from './pages/HomePage';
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
import { supabase } from './utils/supabaseClient';

function App() {
  const [user, setUser] = useState(null);
  const [activeShop, setActiveShop] = useState(null);
  const [isSellerMode, setIsSellerMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const MAX_SHOPS = 2;

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!mounted) return;
        if (session?.user) {
          const { data: userData } = await supabase
            .from('users')
            .select('*, role')
            .eq('id', session.user.id)
            .maybeSingle();

          const { data: shopsData } = await supabase
            .from('shops')
            .select('*')
            .eq('owner_id', session.user.id)
            .limit(MAX_SHOPS);

          const shopsWithWallets = [];
          for (const shop of (shopsData || [])) {
            const { data: wallet, error: walletError } = await supabase
              .from('shop_wallets')
              .select('*')
              .eq('shop_id', shop.id)
              .single();
            if (walletError && walletError.code === 'PGRST116') {
              const { data: newWallet } = await supabase
                .from('shop_wallets')
                .insert({ shop_id: shop.id, balance: 0 })
                .select()
                .single();
              shopsWithWallets.push({ ...shop, wallet: newWallet });
            } else if (walletError) {
              console.error("Ошибка чтения кошелька: ", walletError);
              shopsWithWallets.push({ ...shop, wallet: null });
            } else {
              shopsWithWallets.push({ ...shop, wallet });
            }
          }
          if (mounted) {
            setUser({
              ...(userData || { id: session.user.id }),
              role: userData?.role || 'user',
              isSeller: shopsWithWallets.length > 0,
              shops: shopsWithWallets
            });
            if (shopsWithWallets[0]) setActiveShop(shopsWithWallets[0]);
          }
        }
      } catch (error) {
        console.error('Ошибка инициализации:', error);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    init();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && mounted) {
        setUser(null);
        setActiveShop(null);
        setIsSellerMode(false);
      }
    });
    return () => {
      mounted = false;
      subscription?.unsubscribe();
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
      setUser(prev => prev ? ({
        ...prev,
        shops: [{ ...newShop, wallet }, ...prev.shops].slice(0, MAX_SHOPS),
        isSeller: true
      }) : prev);
      setActiveShop({ ...newShop, wallet });
    } catch (error) {
      console.error('Ошибка при добавлении магазина:', error);
    }
  };

  if (loading) {
    return <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>Загрузка...</div>;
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
  
  // Состояние для счетчика непрочитанных сообщений
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);

  const handleShopSwitch = (shop) => {
    handleToggleShop(shop);
    navigate(`/shops/${shop.id}`);
  };

  // ✅ ИСПРАВЛЕННЫЙ ПОДСЧЕТ: Надежный поиск непрочитанных сообщений через orders и messages
  useEffect(() => {
    if (!user) {
      setTotalUnreadCount(0);
      return;
    }

    const countUnreadMessages = async () => {
      try {
        let conversationIds = [];

        if (user.isSeller && activeShop) {
          // 1. Получаем ID покупателей из заказов этого магазина
          const { data: orders } = await supabase
            .from('orders')
            .select('buyer_id')
            .eq('shop_id', activeShop.id);
          
          if (orders && orders.length > 0) {
            conversationIds = orders.map(o => o.buyer_id);
          }

          // 2. Также проверяем таблицу messages напрямую для продавца (на случай диалогов без заказов)
          const { data: directMsgs } = await supabase
            .from('messages')
            .select('conversation_id')
            .eq('recipient_id', user.id);

          if (directMsgs && directMsgs.length > 0) {
            conversationIds = [...conversationIds, ...directMsgs.map(m => m.conversation_id)];
          }
        } else {
          // Покупатель: получаем shop_id из заказов
          const { data: orders } = await supabase
            .from('orders')
            .select('shop_id')
            .eq('buyer_id', user.id);
          
          if (orders && orders.length > 0) {
            conversationIds = orders.map(o => o.shop_id);
          }
        }

        // Убираем дубликаты ID
        conversationIds = [...new Set(conversationIds.filter(Boolean))];

        if (conversationIds.length === 0) {
          setTotalUnreadCount(0);
          return;
        }

        // Считаем непрочитанные сообщения в этих беседах
        const { count } = await supabase
          .from('messages')
          .select('*', { count: 'exact', head: true })
          .in('conversation_id', conversationIds)
          .eq('is_read', false)
          .neq('sender_id', user.id);

        setTotalUnreadCount(count || 0);
      } catch (err) {
        console.error('Ошибка подсчета непрочитанных:', err);
      }
    };

    countUnreadMessages();

    // Real-time подписка на новые или измененные сообщения
    const channel = supabase
      .channel('unread-messages-counter')
      .on('postgres_changes', 
        { 
          event: 'INSERT', 
          schema: 'public', 
          table: 'messages' 
        },
        () => {
          countUnreadMessages();
        }
      )
      .on('postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages'
        },
        () => {
          countUnreadMessages();
        }
      )
      .subscribe();

    return () => {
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
          <Route path="/" element={
            !user ? (
              <Navigate to="/login" replace />
            ) : (user?.role === 'owner' || user?.role === 'admin') ? (
              <Navigate to="/admin" replace />
            ) : isSellerMode ? (
              <Navigate to="/manage-shops" replace />
            ) : (
              <ShopsPage user={user} />
            )
          } />
          <Route path="/catalog" element={
            user && !isSellerMode ? <Catalog user={user} /> : <Navigate to="/" />
          } />
          <Route path="/shops" element={
            user && !isSellerMode ? <ShopsPage user={user} /> : <Navigate to="/" />
          } />
          <Route path="/shops/:id" element={
            user ? <ShopPage user={user} activeShop={activeShop} isSellerMode={isSellerMode} /> : <LoginPage />
          } />
          <Route path="/chat/:conversationId?" element={
            user ? <ChatPage user={user} activeShop={activeShop} isSellerMode={isSellerMode} /> : <LoginPage />
          } />
          <Route path="/login" element={!user ? <LoginPage /> : <Navigate to="/" />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/create-shop" element={
            user ? <CreateShopPage user={user} onShopCreated={handleAddShop} /> : <LoginPage />
          } />
          <Route path="/manage-shops" element={
            user ? <ManageShopsPage user={user} activeShop={activeShop} onShopSelect={handleShopSwitch} /> : <Navigate to="/" />
          } />
          <Route path="/edit-shop/:id" element={user ? <EditShopPage user={user} /> : <LoginPage />} />
          <Route path="/create-product/:shopId" element={user ? <AddProductPage user={user} /> : <LoginPage />} />
          <Route path="/edit-product/:id" element={user ? <EditProductPage user={user} /> : <LoginPage />} />
          <Route path="/cart" element={
            user && !isSellerMode ? <CheckoutPage user={user} /> : <Navigate to="/" />
          } />
          <Route path="/my-orders" element={
            user && !isSellerMode ? <MyOrdersPage user={user} /> : <Navigate to="/" />
          } />
          <Route path="/order/:id" element={
            user && !isSellerMode ? <OrderPage user={user} /> : <Navigate to="/" />
          } />
          <Route path="/seller-orders" element={
            user && isSellerMode && activeShop ? <SellerOrdersPage user={user} activeShop={activeShop} isSellerMode={isSellerMode} /> : <Navigate to="/" />
          } />
          <Route path="/balance" element={
            user ? <BalancePage user={user} currentRole={isSellerMode ? 'seller' : 'buyer'} currentShopId={activeShop?.id} /> : <LoginPage />
          } />
          <Route path="/admin" element={
            (user?.role === 'owner' || user?.role === 'admin')
              ? <AdminPanel user={user} />
              : <Navigate to="/" />
          } />
          <Route path="/platform-balance" element={
            (user?.role === 'owner' || user?.role === 'admin')
              ? <PlatformBalancePage />
              : <Navigate to="/" />
          } />
          <Route path="/auth/v1/callback" element={<Navigate to="/" />} />
        </Routes>
      </main>
      <footer className="footer" style={{ textAlign: 'center', padding: '20px', color: '#666', borderTop: '1px solid #eee', marginTop: '40px' }}>
        <p>© 2025 Surprise Flowers. Все права защищены.</p>
      </footer>
    </div>
  );
}

export default App;