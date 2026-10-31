// src/i18n.js
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import ru from './locales/ru.json';
import en from './locales/en.json';
import uz from './locales/uz.json';

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      ru: { translation: ru },
      en: { translation: en },
      uz: { translation: uz }
    },
    lng: 'ru', // Жестко задаем русский язык как язык по умолчанию при старте/выходе
    fallbackLng: 'ru',
    detection: {
      order: ['localStorage', 'cookie', 'htmlTag'], // Удалили navigator, чтобы язык системы не перебивал русский
      caches: ['localStorage']
    },
    interpolation: {
      escapeValue: false
    }
  });

export default i18n;