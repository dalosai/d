import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ru from './locales/ru.json';

const stored = localStorage.getItem('lang');
const browser = navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';
const lng = stored === 'ru' || stored === 'en' ? stored : browser;

void i18n.use(initReactI18next).init({
  resources: { ru: { translation: ru }, en: { translation: en } },
  lng,
  fallbackLng: 'ru',
  interpolation: { escapeValue: false },
});

i18n.on('languageChanged', (language) => {
  localStorage.setItem('lang', language);
  document.documentElement.lang = language;
});

export { i18n };
