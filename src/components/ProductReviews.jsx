// src/components/ProductReviews.jsx
import { useState, useEffect } from 'react';
import { supabase } from '../utils/supabaseClient';
import { useAuth } from '../contexts/AuthContext';

export default function ProductReviews({ productId, onClose }) {
  const { user } = useAuth();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchReviews();
  }, [productId]);

  const fetchReviews = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('reviews')
        .select('*')
        .eq('product_id', productId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setReviews(data || []);
    } catch (err) {
      console.error('Error fetching reviews:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!user) return;

    try {
      setSubmitting(true);
      setError(null);

      const { error } = await supabase
        .from('reviews')
        .upsert([
          {
            user_id: user.id,
            product_id: productId,
            rating: Number(rating),
            comment: comment.trim()
          }
        ], { onConflict: 'user_id, product_id' });

      if (error) throw error;

      setComment('');
      await fetchReviews();
      
      // Автоматическое закрытие модалки при успешной отправке
      if (onClose) onClose();
    } catch (err) {
      console.error('Error submitting review:', err);
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const averageRating = reviews.length > 0 
    ? (reviews.reduce((acc, item) => acc + item.rating, 0) / reviews.length).toFixed(1) 
    : 0;

  return (
    <div style={{ position: 'relative' }}>
      {/* Кнопка «X» в самом правом верхнем углу */}
      {onClose && (
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '-15px',
            right: '-15px',
            background: '#f1f3f5',
            border: 'none',
            borderRadius: '50%',
            width: '32px',
            height: '32px',
            fontSize: '1rem',
            cursor: 'pointer',
            color: '#333',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 5px rgba(0,0,0,0.15)',
            zIndex: 10
          }}
        >
          ✕
        </button>
      )}

      <h3 style={{ marginBottom: '15px', fontSize: '1.2rem', color: '#333', paddingRight: '30px' }}>
        Отзывы о товаре {reviews.length > 0 && `(${averageRating} ⭐ / ${reviews.length})`}
      </h3>

      {/* Список отзывов */}
      {loading ? (
        <p style={{ color: '#666' }}>Загрузка отзывов...</p>
      ) : reviews.length === 0 ? (
        <p style={{ color: '#666', fontStyle: 'italic' }}>Пока нет отзывов. Станьте первым, кто оставит оценку!</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px', maxHeight: '250px', overflowY: 'auto', paddingRight: '5px' }}>
          {reviews.map((rev) => (
            <div key={rev.id} style={{ padding: '12px', backgroundColor: '#fdfdfd', borderRadius: '8px', border: '1px solid #e0e0e0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                <span style={{ fontWeight: 'bold', color: '#e91e63' }}>
                  {'⭐'.repeat(rev.rating)} ({rev.rating}/5)
                </span>
                <span style={{ fontSize: '0.8rem', color: '#888' }}>
                  {new Date(rev.created_at).toLocaleDateString()}
                </span>
              </div>
              {rev.comment ? (
                <p style={{ margin: '5px 0 0 0', color: '#333', fontSize: '0.95rem', wordBreak: 'break-word' }}>
                  {rev.comment}
                </p>
              ) : (
                <p style={{ margin: '5px 0 0 0', color: '#999', fontSize: '0.85rem', fontStyle: 'italic' }}>
                  Пользователь оставил только оценку без комментария.
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Форма добавления отзыва */}
      {user ? (
        <form onSubmit={handleSubmitReview} style={{ marginTop: '20px', borderTop: '1px solid #ddd', paddingTop: '15px' }}>
          <h4 style={{ fontSize: '1rem', marginBottom: '10px' }}>Оставить свой отзыв</h4>
          
          {error && <div style={{ color: 'red', marginBottom: '10px', fontSize: '0.85rem' }}>{error}</div>}

          <div style={{ marginBottom: '10px' }}>
            <label style={{ marginRight: '10px', fontWeight: '500' }}>Оценка:</label>
            <select 
              value={rating} 
              onChange={(e) => setRating(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #ccc' }}
            >
              <option value="5">⭐⭐⭐⭐⭐ (5 - Отлично)</option>
              <option value="4">⭐⭐⭐⭐ (4 - Хорошо)</option>
              <option value="3">⭐⭐⭐ (3 - Нормально)</option>
              <option value="2">⭐⭐ (2 - Плохо)</option>
              <option value="1">⭐ (1 - Ужасно)</option>
            </select>
          </div>

          <div style={{ marginBottom: '10px' }}>
            <textarea
              rows="3"
              placeholder="Напишите ваш комментарий о товаре..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #ccc', resize: 'vertical', boxSizing: 'border-box' }}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            style={{
              backgroundColor: '#e91e63',
              color: 'white',
              border: 'none',
              padding: '10px 20px',
              borderRadius: '6px',
              fontWeight: 'bold',
              cursor: 'pointer',
              width: '100%'
            }}
          >
            {submitting ? 'Отправка...' : 'Отправить отзыв'}
          </button>
        </form>
      ) : (
        <p style={{ marginTop: '15px', fontSize: '0.9rem', color: '#666', textAlign: 'center' }}>
          Пожалуйста, <a href="/login" style={{ color: '#e91e63', textDecoration: 'underline' }}>войдите в систему</a>, чтобы оставить отзыв.
        </p>
      )}
    </div>
  );
}