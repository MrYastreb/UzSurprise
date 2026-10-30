/* ShopCard стили */
.shop-card {
  border: 1px solid #eee;
  border-radius: 12px;
  overflow: hidden;
  background: white;
  box-shadow: 0 2px 8px rgba(0,0,0,0.05);
  transition: transform 0.2s;
}

.shop-card:hover {
  transform: translateY(-3px);
}

.shop-name {
  margin: 10px 0 5px;
  font-size: 1.1rem;
  font-weight: 500;
  color: #333;
}

.shop-description {
  color: #666;
  font-size: 0.9rem;
  margin-bottom: 10px;
  min-height: 40px;
}

.shop-details {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 15px;
  color: #666;
  font-size: 0.85rem;
}

.shop-link {
  display: block;
  text-decoration: none;
}

.shop-link button {
  width: 100%;
}

/* Адаптивность */
@media (max-width: 480px) {
  .shop-name {
    font-size: 1rem;
    white-space: normal !important;
    word-wrap: break-word !important;
  }
}