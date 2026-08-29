import { useAppStore } from '../store/useAppStore';
import { en, TranslationKey } from './en';
import { hi } from './hi';
import { mr } from './mr';
import { AppLanguage } from '../types';

const dictionaries: Record<AppLanguage, Record<TranslationKey, string>> = {
  en,
  hi,
  mr,
};

export const useTranslation = () => {
  const { settings } = useAppStore();
  const currentLang = (settings.language || 'en') as AppLanguage;
  const dict = dictionaries[currentLang] || en;

  const t = (key: TranslationKey, params?: Record<string, string | number>): string => {
    let text = dict[key] || en[key] || String(key);
    if (params) {
      Object.entries(params).forEach(([paramKey, paramVal]) => {
        text = text.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), String(paramVal));
      });
    }
    return text;
  };

  return { t, language: currentLang };
};
