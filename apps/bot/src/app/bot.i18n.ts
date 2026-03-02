import en from './locales/en.json';
import fa from './locales/fa.json';
import ar from './locales/ar.json';

export type TranslationKey = keyof typeof en;
export const botBundles = { en, fa, ar };
