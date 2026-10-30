// src/pages/ChatPage.jsx
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../utils/supabaseClient';

// Функция для воспроизведения звука сообщения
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

// Функция для браузерных уведомлений
const showBrowserNotification = (title, body) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, {
      body: body,
      icon: '/logo.png',
      badge: '/badge.png'
    });
  }
};

export default function ChatPage({ user, activeShop, isSellerMode }) {
  const { t } = useTranslation();
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState('default');
  
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);

  // Запрос разрешения на уведомления
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(permission => {
        setNotificationPermission(permission);
        console.log('Разрешение на уведомления:', permission);
      });
    } else if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  // Прокрутка вниз при новых сообщениях
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (isSellerMode && !activeShop) {
      setLoading(false);
      return;
    }
    if (conversationId) {
      loadConversation(conversationId);
    } else {
      loadConversations();
    }
  }, [user, conversationId, activeShop, isSellerMode]);

  // Real-time подписка на новые и обновленные сообщения (для галочек статуса)
  useEffect(() => {
    if (!conversationId) return;
    
    const listenConversationId = isSellerMode ? conversationId : user.id;
    
    const channel = supabase
      .channel(`chat:${listenConversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${listenConversationId}`
        },
        (payload) => {
          console.log('📩 Новое сообщение получено через Realtime:', payload.new);
          
          setMessages(prev => {
            if (prev.some(msg => msg.id === payload.new.id)) {
              return prev;
            }
            return [...prev, payload.new];
          });
          
          if (payload.new.sender_id !== user.id) {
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
          filter: `conversation_id=eq.${listenConversationId}`
        },
        (payload) => {
          console.log('🔄 Статус сообщения обновлен (прочитано):', payload.new);
          setMessages(prev => prev.map(msg => msg.id === payload.new.id ? payload.new : msg));
        }
      )
      .subscribe((status) => {
        console.log('🟢 Статус подписки на сообщения:', status);
      });

    return () => {
      console.log('🔴 Отписка от канала сообщений');
      supabase.removeChannel(channel);
    };
  }, [conversationId, user.id, isSellerMode, t]);

  // Функция загрузки списка диалогов с корректным подсчетом счетчиков
  const loadConversations = async () => {
    setLoading(true);
    try {
      let query;
      if (isSellerMode && activeShop) {
        query = await supabase
          .from('orders')
          .select(`
            id, 
            buyer_id, 
            created_at, 
            users(id, email, first_name, last_name),
            order_items(products(name_ru, image_url))
          `)
          .eq('shop_id', activeShop.id)
          .order('created_at', { ascending: false });
      } else {
        query = await supabase
          .from('orders')
          .select(`
            id, 
            shop_id, 
            created_at, 
            shops(id, name, owner_id),
            order_items(products(name_ru, image_url))
          `)
          .eq('buyer_id', user.id)
          .order('created_at', { ascending: false });
      }
      
      if (query.error) throw query.error;
      
      const uniqueConversations = [];
      const seen = new Set();
      
      for (const order of query.data || []) {
        const key = isSellerMode ? order.buyer_id : order.shop_id;
        
        if (!seen.has(key) && key) {
          seen.add(key);
          
          const messagesConversationId = isSellerMode ? order.buyer_id : user.id;
          
          const { data: recentMessages } = await supabase
            .from('messages')
            .select('*')
            .eq('conversation_id', messagesConversationId)
            .order('created_at', { ascending: false })
            .limit(1);
          
          let unreadCount = 0;
          if (messagesConversationId) {
            const { count, error: countError } = await supabase
              .from('messages')
              .select('*', { count: 'exact', head: true })
              .eq('conversation_id', messagesConversationId)
              .eq('is_read', false)
              .neq('sender_id', user.id);
            
            if (!countError) {
              unreadCount = count || 0;
            }
          }
          
          let userName;
          let productImage = null;
          let productName = null;
          
          if (isSellerMode) {
            const firstName = order.users?.first_name || '';
            const lastName = order.users?.last_name || '';
            userName = `${firstName} ${lastName}`.trim() || order.users?.email || t('nav.buyer');
            
            if (order.order_items && order.order_items[0]?.products) {
              productImage = order.order_items[0].products.image_url;
              productName = order.order_items[0].products.name_ru;
            }
          } else {
            userName = order.shops?.name || t('nav.shops');
          }
          
          const lastMessage = recentMessages?.[0]?.content || (recentMessages?.[0]?.image_url ? t('chat.photo') : '');
          const lastMessageTime = recentMessages?.[0]?.created_at;
          
          uniqueConversations.push({ 
            id: key, 
            name: userName,
            productImage,
            productName,
            lastMessage,
            lastMessageTime,
            unreadCount: unreadCount,
            orderId: order.id
          });
        }
      }
      
      setConversations(uniqueConversations);
    } catch (err) {
      console.error('Ошибка загрузки диалогов:', err);
    } finally {
      setLoading(false);
    }
  };

  // Функция загрузки конкретного диалога
  const loadConversation = async (convId) => {
    setLoading(true);
    try {
      let conversationData;
      let messagesConversationId;
      
      if (isSellerMode && activeShop) {
        const { data } = await supabase
          .from('orders')
          .select(`buyer_id, users(email, first_name, last_name)`)
          .eq('shop_id', activeShop.id)
          .eq('buyer_id', convId)
          .limit(1)
          .single();
        
        if (data) {
          const fullName = `${data.users?.first_name || ''} ${data.users?.last_name || ''}`.trim();
          conversationData = { id: convId, name: fullName || data.users?.email || t('nav.buyer') };
        }
        
        messagesConversationId = convId;
        
      } else {
        const { data } = await supabase
          .from('shops')
          .select('name')
          .eq('id', convId)
          .single();
        
        if (data) {
          conversationData = { id: convId, name: data.name || t('nav.shops') };
        }
        
        messagesConversationId = user.id;
      }
      
      if (conversationData) setSelectedConversation(conversationData);
      
      const { data: msgsData, error: msgsError } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', messagesConversationId)
        .order('created_at', { ascending: true });
      
      if (msgsError) console.error('Ошибка загрузки сообщений:', msgsError);
      else setMessages(msgsData || []);

      // Помечаем как прочитанные входящие сообщения
      await supabase
        .from('messages')
        .update({ is_read: true })
        .eq('conversation_id', messagesConversationId)
        .eq('is_read', false)
        .neq('sender_id', user.id);

      await loadConversations();
      
    } catch (err) {
      console.error('Ошибка загрузки разговора:', err);
    } finally {
      setLoading(false);
    }
  };

  // Отправка сообщения
  const handleSend = async (imageUrl = null) => {
    if ((!newMessage.trim() && !imageUrl) || !selectedConversation) return;
    try {
      let recipientId, chatId;
      if (isSellerMode) {
        recipientId = selectedConversation.id;
        chatId = selectedConversation.id;
      } else {
        const { data: shopData } = await supabase
          .from('shops')
          .select('owner_id')
          .eq('id', selectedConversation.id)
          .single();
        recipientId = shopData?.owner_id;
        chatId = user.id;
      }
      
      const msgData = {
        conversation_id: chatId,
        sender_id: user.id,
        recipient_id: recipientId,
        content: newMessage.trim(),
        image_url: imageUrl,
        is_read: false,
        created_at: new Date().toISOString()
      };

      const { data, error } = await supabase
        .from('messages')
        .insert(msgData)
        .select()
        .single();
        
      if (error) throw error;

      if (data) {
        setMessages(prev => {
          if (prev.some(m => m.id === data.id)) return prev;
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
    } catch (error) {
      console.error('Ошибка загрузки:', error);
      alert('Ошибка загрузки фото: ' + error.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const openChat = (conversation) => {
    navigate(`/chat/${conversation.id}`);
  };

  if (loading) return <div style={{ padding: '40px', textAlign: 'center' }}>{t('common.loading')}</div>;

  if (conversationId && selectedConversation) {
    const uniqueMessages = messages.filter((msg, index, self) => 
      index === self.findIndex(m => m.id === msg.id)
    );

    return (
      <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', height: 'calc(100vh - 100px)' }}>
        <button
          onClick={() => navigate('/chat')}
          style={{ marginBottom: '10px', padding: '10px', cursor: 'pointer', backgroundColor: '#e91e63', color: 'white', border: 'none', borderRadius: '4px', width: '100%' }}
        >
          {t('chat.backToList')}
        </button>
        <h2 style={{ marginBottom: '10px' }}>{t('nav.chat')}: {selectedConversation.name}</h2>
        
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
            <p style={{ color: '#999', textAlign: 'center', padding: '40px' }}>{t('chat.noMessages')}</p>
          ) : (
            uniqueMessages.map(msg => {
              const isMe = msg.sender_id === user.id;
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
          {conversations.map(conv => (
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
                        flexShrink: '0'
                      }}>
                        {conv.unreadCount}
                      </div>
                    )}
                  </div>
                  
                  {conv.productName && (
                    <div style={{ 
                      color: '#666', 
                      fontSize: '0.85rem', 
                      marginBottom: '4px', 
                      whiteSpace: 'nowrap', 
                      overflow: 'hidden', 
                      textOverflow: 'ellipsis' 
                    }}>
                      🛍️ {conv.productName}
                    </div>
                  )}
                  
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