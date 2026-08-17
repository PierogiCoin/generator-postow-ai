import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import plTranslations from './locales/pl/translation.json';
import enTranslations from './locales/en/translation.json';

const isBrowser = typeof window !== 'undefined';

i18n.use(initReactI18next);

if (isBrowser) {
  i18n.use(LanguageDetector);
}

void i18n.init({
  lng: isBrowser ? undefined : 'pl',
  fallbackLng: 'pl',
  resources: {
    pl: { translation: plTranslations },
    en: { translation: enTranslations },
  },
  defaultNS: 'translation',
  interpolation: {
    escapeValue: false,
  },
  detection: {
    order: ['localStorage', 'navigator', 'htmlTag'],
    caches: ['localStorage'],
  },
  react: {
    useSuspense: false,
  },
  initImmediate: true,
});

export default Promise.resolve(i18n);
export { i18n };
