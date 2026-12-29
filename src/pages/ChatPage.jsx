// src/pages/ChatPage.jsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase, supabaseRestGet } from '../utils/supabaseClient';

const playMessageSound = () => {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.frequency.value = 800;
    oscillator.type = 'sine';
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.3);
  } catch (err) {
    console.error('Ошибка воспроизведения звука:', err);
  }
};

const showBrowserNotification = (title, body) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, {
      body: body,
      icon: '/logo.png',
      badge: '/badge.png'
    });
  }
};

export default function ChatPage({ user, activeShop, isSellerMode, isAdminView }) {
  const { t } = useTranslation();
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState('default');
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const currentUserId = user?.id || null;
  const activeShopId = activeShop?.id || null;

  // Админ-просмотр (все чаты, только чтение) — ТОЛЬКО по явному prop из App.
  // НЕ определяется по user.role / user.email: иначе владелец не может писать
  // как покупатель/продавец. В buyer/seller isAdmin === false → полноценный чат.
  const isAdmin = isAdminView === true;

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then((permission) => {
        setNotificationPermission(permission);
      });
    } else if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadConversations = useCallback(
    async ({ isCancelled = () => false } = {}) => {
      if (!currentUserId) return;
      setLoading(true);
      setError(null);
      const watchdogTimer = setTimeout(() => {
        if (!isCancelled()) {
          setLoading(false);
          setError('Loading took too long');
        }
      }, 8000);
      try {
        let ordersPath =
          '/orders?select=id,buyer_id,shop_id,created_at,shops(id,name,owner_id),order_items(products(name_ru,image_url))&order=created_at.desc';
        if (isAdmin && !activeShopId) {
          // Все заказы — только в явном админ-режиме
        } else if (isSellerMode && activeShopId) {
          ordersPath += `&shop_id=eq.${encodeURIComponent(activeShopId)}`;
        } else {
          ordersPath += `&buyer_id=eq.${encodeURIComponent(currentUserId)}`;
        }
        const ordersRaw = await supabaseRestGet(ordersPath);
        if (isCancelled()) return;
        const ordersData = Array.isArray(ordersRaw) ? ordersRaw : [];
        if (ordersData.length === 0) {
          setConversations([]);
          setError(null);
          return;
        }
        const buyerIds = [...new Set(ordersData.map((o) => o.buyer_id).filter(Boolean))];
        let usersMap = {};
        if (buyerIds.length > 0) {
          const encodedIds = buyerIds.map((id) => encodeURIComponent(id)).join(',');
          const usersRaw = await supabaseRestGet(
            `/users?select=id,email,first_name,last_name&id=in.(${encodedIds})`
          );
          if (isCancelled()) return;
          if (Array.isArray(usersRaw)) {
            usersRaw.forEach((u) => {
              usersMap[u.id] = u;
            });
          }
        }
        const orderIds = ordersData.map((o) => o.id).filter(Boolean);
        let allMessages = [];
        if (orderIds.length > 0) {
          const encodedOrderIds = orderIds.map((id) => encodeURIComponent(id)).join(',');
          const msgsRaw = await supabaseRestGet(
            `/messages?select=conversation_id,sender_id,recipient_id,content,image_url,created_at,is_read&conversation_id=in.(${encodedOrderIds})&order=created_at.desc`
          );
          if (isCancelled()) return;
          if (Array.isArray(msgsRaw)) {
            allMessages = msgsRaw;
          }
        }
        const messagesMap = {};
        const unreadMap = {};
        allMessages.forEach((msg) => {
          const key = msg.conversation_id;
          if (key) {
            if (!messagesMap[key]) {
              messagesMap[key] = msg;
            }
            if (!msg.is_read && msg.sender_id !== currentUserId) {
              unreadMap[key] = (unreadMap[key] || 0) + 1;
            }
          }
        });
        const convsList = ordersData.map((order) => {
          const orderId = order.id;
          const recentMsg = messagesMap[orderId];
          const lastMessageText =
            recentMsg?.content || (recentMsg?.image_url ? t('chat.photo') : '');
          const lastMessageTime = recentMsg?.created_at;
          const unreadCount = unreadMap[orderId] || 0;
          const orderUser = usersMap[order.buyer_id];
          const buyerName =
            `${orderUser?.first_name || ''} ${orderUser?.last_name || ''}`.trim() ||
            orderUser?.email ||
            t('nav.buyer');
          const shopName = order.shops?.name || '';
          let productImage = null;
          let productName = null;
          if (order.order_items && order.order_items[0]?.products) {
            productImage = order.order_items[0].products.image_url;
            productName = order.order_items[0].products.name_ru;
          }
          let titleName;
          if (isAdmin || isSellerMode) {
            titleName = `${shopName ? `[${shopName}] ` : ''}${buyerName} (${productName || 'Заказ'})`;
          } else {
            titleName = `${shopName || t('nav.shops')}${productName ? ` — ${productName}` : ''}`;
          }
          return {
            id: orderId,
            name: titleName,
            buyerId: order.buyer_id,
            ownerId: order.shops?.owner_id,
            productImage,
            productName,
            lastMessage: lastMessageText,
            lastMessageTime,
            unreadCount
          };
        });
        setConversations(convsList);
        setError(null);
      } catch (err) {
        if (isCancelled()) return;
        console.error('Ошибка загрузки диалогов:', err);
        setError(err?.message || 'Failed to load dialogs');
      } finally {
        clearTimeout(watchdogTimer);
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [currentUserId, activeShopId, isSellerMode, isAdmin, t]
  );

  const loadConversation = useCallback(
    async (orderId, { isCancelled = () => false } = {}) => {
      if (!currentUserId) return;
      setLoading(true);
      setError(null);
      const watchdogTimer = setTimeout(() => {
        if (!isCancelled()) {
          setLoading(false);
          setError('Loading took too long');
        }
      }, 8000);
      try {
        const ordersRaw = await supabaseRestGet(
          `/orders?select=id,buyer_id,shop_id,shops(name,owner_id),order_items(products(name_ru,image_url))&id=eq.${encodeURIComponent(orderId)}&limit=1`
        );
        if (isCancelled()) return;
        const orderData = Array.isArray(ordersRaw) ? ordersRaw[0] : null;
        if (!orderData) {
          throw new Error('Заказ не найден');
        }
        let buyerName = t('nav.buyer');
        if (orderData.buyer_id) {
          const usersRaw = await supabaseRestGet(
            `/users?select=email,first_name,last_name&id=eq.${encodeURIComponent(orderData.buyer_id)}&limit=1`
          );
          if (isCancelled()) return;
          const userData = Array.isArray(usersRaw) ? usersRaw[0] : null;
          if (userData) {
            buyerName =
              `${userData.first_name || ''} ${userData.last_name || ''}`.trim() ||
              userData.email ||
              t('nav.buyer');
          }
        }
        const shopStr = orderData.shops?.name || t('nav.shops');
        const prodName = orderData.order_items?.[0]?.products?.name_ru || '';
        const buyerId = orderData.buyer_id;
        const ownerId = orderData.shops?.owner_id;
        const displayName = `${shopStr} / ${buyerName}${prodName ? ` — ${prodName}` : ''}`;
        setSelectedConversation({
          id: orderId,
          name: displayName,
          buyerId,
          ownerId
        });
        const msgsData = await supabaseRestGet(
          `/messages?select=*&conversation_id=eq.${encodeURIComponent(orderId)}&order=created_at.asc`
        );
        if (isCancelled()) return;
        setMessages(Array.isArray(msgsData) ? msgsData : []);
        setError(null);
        // Отметки прочтения — только для участников, не для админ-просмотра
        if (!isAdmin) {
          await supabase
            .from('messages')
            .update({ is_read: true })
            .eq('conversation_id', orderId)
            .eq('is_read', false)
            .neq('sender_id', currentUserId);
        }
      } catch (err) {
        if (isCancelled()) return;
        console.error('Ошибка загрузки разговора:', err);
        setError(err?.message || 'Failed to load conversation');
      } finally {
        clearTimeout(watchdogTimer);
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [currentUserId, isAdmin, t]
  );

  useEffect(() => {
    if (!currentUserId) {
      setLoading(false);
      navigate('/login');
      return;
    }
    let cancelled = false;
    if (conversationId) {
      loadConversation(conversationId, { isCancelled: () => cancelled });
    } else {
      loadConversations({ isCancelled: () => cancelled });
    }
    return () => {
      cancelled = true;
    };
  }, [currentUserId, conversationId, navigate, loadConversation, loadConversations]);

  useEffect(() => {
    if (!conversationId || !currentUserId) return;
    const channel = supabase
      .channel(`chat:order:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`
        },
        (payload) => {
          setMessages((prev) => {
            if (prev.some((msg) => msg.id === payload.new.id)) {
              return prev;
            }
            return [...prev, payload.new];
          });
          if (payload.new.sender_id !== currentUserId) {
            playMessageSound();
            if (document.hidden) {
              showBrowserNotification(
                t('chat.newNotification'),
                payload.new.content || t('chat.photo')
              );
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`
        },
        (payload) => {
          setMessages((prev) =>
            prev.map((msg) => (msg.id === payload.new.id ? payload.new : msg))
          );
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, currentUserId, t]);

  const handleSend = async (imageUrl = null) => {
    if (isAdmin || !currentUserId) return;
    if ((!newMessage.trim() && !imageUrl) || !selectedConversation) return;
    try {
      const recipientId = isSellerMode
        ? selectedConversation.buyerId
        : selectedConversation.ownerId;
      const msgData = {
        conversation_id: selectedConversation.id,
        sender_id: currentUserId,
        recipient_id: recipientId,
        content: newMessage.trim(),
        image_url: imageUrl,
        is_read: false,
        created_at: new Date().toISOString()
      };
      const { data, error: insertError } = await supabase
        .from('messages')
        .insert(msgData)
        .select()
        .single();
      if (insertError) throw insertError;
      if (data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.id)) return prev;
          return [...prev, data];
        });
      }
      setNewMessage('');
    } catch (err) {
      console.error('Ошибка отправки:', err);
      alert('Ошибка отправки: ' + err.message);
    }
  };

  const handleFileUpload = async (e) => {
    if (isAdmin) return;
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('Файл слишком большой. Максимум 5 МБ.');
      return;
    }
    setUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random()}.${fileExt}`;
      const filePath = `${fileName}`;
      const { error: uploadError } = await supabase.storage
        .from('chat-images')
        .upload(filePath, file);
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage
        .from('chat-images')
        .getPublicUrl(filePath);
      await handleSend(publicUrl);
    } catch (uploadErr) {
      console.error('Ошибка загрузки:', uploadErr);
      alert('Ошибка загрузки фото: ' + uploadErr.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const openChat = (conversation) => {
    navigate(`/chat/${conversation.id}`);
  };

  if (loading) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>{t('common.loading')}</div>;
  }
  if (error && (conversationId ? !selectedConversation : conversations.length === 0)) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: '#d32f2f' }}>
        <div style={{ marginBottom: '15px' }}>{error}</div>
        <button
          onClick={() =>
            conversationId ? loadConversation(conversationId) : loadConversations()
          }
          style={{
            padding: '10px 20px',
            backgroundColor: '#e91e63',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer'
          }}
        >
          {t('shopsPage.retry') || 'Повторить'}
        </button>
      </div>
    );
  }

  if (conversationId && selectedConversation) {
    const uniqueMessages = messages.filter(
      (msg, index, self) => index === self.findIndex((m) => m.id === msg.id)
    );
    return (
      <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', height: 'calc(100vh - 100px)' }}>
        <button
          onClick={() => navigate(isAdmin ? '/admin' : '/chat')}
          style={{ marginBottom: '10px', padding: '10px', cursor: 'pointer', backgroundColor: '#e91e63', color: 'white', border: 'none', borderRadius: '4px', width: '100%' }}
        >
          {isAdmin ? t('chat.backToAdmin', '← Назад в админ-панель') : t('chat.backToList')}
        </button>
        <h2 style={{ marginBottom: '10px', fontSize: '1.2rem' }}>💬 {selectedConversation.name}</h2>
        {notificationPermission === 'denied' && (
          <div style={{ padding: '8px', backgroundColor: '#fff3cd', borderRadius: '4px', marginBottom: '10px', fontSize: '0.85rem' }}>
            {t('chat.notificationsDisabled')}
          </div>
        )}
        <div style={{
          border: '1px solid #ddd',
          borderRadius: '8px',
          padding: '20px',
          flex: 1,
          overflowY: 'auto',
          marginBottom: '20px',
          backgroundColor: '#fafafa'
        }}>
          {uniqueMessages.length === 0 ? (
            <p style={{ color: '#999', textAlign: 'center', padding: '40px' }}>
              {isAdmin ? t('chat.adminEmpty', 'В этом чате пока нет сообщений.') : t('chat.noMessages')}
            </p>
          ) : (
            uniqueMessages.map((msg) => {
              const isMe = msg.sender_id === currentUserId;
              return (
                <div key={msg.id} style={{ marginBottom: '15px', textAlign: isMe ? 'right' : 'left' }}>
                  {msg.content && (
                    <span style={{
                      display: 'inline-block',
                      padding: '10px 15px',
                      borderRadius: '15px',
                      backgroundColor: isMe ? '#e91e63' : '#fff',
                      color: isMe ? 'white' : '#333',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                      maxWidth: '70%',
                      wordWrap: 'break-word',
                      textAlign: 'left'
                    }}>
                      {msg.content}
                    </span>
                  )}
                  {msg.image_url && (
                    <div style={{ marginTop: '5px' }}>
                      <img
                        src={msg.image_url}
                        alt="Фото"
                        style={{
                          maxWidth: '200px',
                          borderRadius: '10px',
                          boxShadow: '0 2px 5px rgba(0,0,0,0.1)',
                          cursor: 'pointer'
                        }}
                        onClick={() => window.open(msg.image_url, '_blank')}
                      />
                    </div>
                  )}
                  <div style={{
                    fontSize: '0.75rem',
                    color: '#888',
                    marginTop: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: isMe ? 'flex-end' : 'flex-start',
                    gap: '5px',
                    padding: '0 4px'
                  }}>
                    <span>{new Date(msg.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
                    {isMe && (
                      <span
                        style={{
                          color: msg.is_read ? '#2196F3' : '#888',
                          fontSize: '0.9rem',
                          fontWeight: 'bold',
                          letterSpacing: '-2px'
                        }}
                        title={msg.is_read ? 'Прочитано' : 'Доставлено'}
                      >
                        {msg.is_read ? '✓✓' : '✓'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
        {isAdmin ? (
          <div style={{
            padding: '12px',
            backgroundColor: '#f1f3f5',
            borderRadius: '8px',
            textAlign: 'center',
            color: '#6c757d',
            fontSize: '0.9rem',
            border: '1px solid #dee2e6'
          }}>
            {t('chat.adminReadonly', '🔒 Режим просмотра администратора (отправка сообщений недоступна)')}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSend()}
              placeholder={t('chat.writeMessage')}
              style={{ flex: 1, padding: '12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '1rem' }}
            />
            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleFileUpload}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              style={{
                padding: '12px',
                backgroundColor: uploading ? '#ccc' : '#f0f0f0',
                border: '1px solid #ddd',
                borderRadius: '8px',
                cursor: uploading ? 'not-allowed' : 'pointer',
                fontSize: '1.2rem'
              }}
              title="Отправить фото"
            >
              {uploading ? '⏳' : '📷'}
            </button>
            <button
              onClick={() => handleSend()}
              disabled={!newMessage.trim() && !uploading}
              style={{
                padding: '12px 20px',
                backgroundColor: newMessage.trim() ? '#e91e63' : '#ccc',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                cursor: newMessage.trim() ? 'pointer' : 'not-allowed'
              }}
            >
              {t('chat.send')}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto' }}>
      <h2 style={{ marginBottom: '20px' }}>{t('chat.myDialogs')}</h2>
      {conversations.length === 0 ? (
        <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#f8f9fa', borderRadius: '8px' }}>
          <p>{t('chat.noDialogs')}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {conversations.map((conv) => (
            <div
              key={conv.id}
              onClick={() => openChat(conv)}
              style={{
                padding: '15px',
                border: '1px solid #ddd',
                borderRadius: '12px',
                cursor: 'pointer',
                backgroundColor: conv.unreadCount > 0 ? '#fff3cd' : 'white',
                transition: 'background-color 0.2s, transform 0.1s',
                boxShadow: conv.unreadCount > 0 ? '0 2px 8px rgba(233, 30, 99, 0.1)' : '0 1px 3px rgba(0,0,0,0.05)'
              }}
              onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-2px)'}
              onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                {conv.productImage && (
                  <img
                    src={conv.productImage}
                    alt={conv.productName}
                    style={{
                      width: '50px',
                      height: '50px',
                      objectFit: 'cover',
                      borderRadius: '8px',
                      flexShrink: 0,
                      border: '1px solid #eee'
                    }}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <div style={{ fontWeight: '600', fontSize: '1rem', color: '#333' }}>
                      {conv.name}
                    </div>
                    {conv.unreadCount > 0 && (
                      <div style={{
                        backgroundColor: '#e91e63',
                        color: 'white',
                        borderRadius: '12px',
                        padding: '2px 8px',
                        fontSize: '0.75rem',
                        fontWeight: 'bold',
                        flexShrink: 0
                      }}>
                        {conv.unreadCount}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{
                      color: conv.unreadCount > 0 ? '#333' : '#666',
                      fontSize: '0.9rem',
                      fontStyle: conv.unreadCount > 0 ? 'normal' : 'italic',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '80%'
                    }}>
                      {conv.lastMessage || t('chat.noMessages')}
                    </div>
                    {conv.lastMessageTime && (
                      <div style={{
                        fontSize: '0.75rem',
                        color: '#999',
                        flexShrink: 0,
                        marginLeft: '8px'
                      }}>
                        {new Date(conv.lastMessageTime).toLocaleTimeString('ru-RU', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}