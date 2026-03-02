export type SupportedLang = 'fa' | 'en' | 'ar';
export type TranslationBundles<Locale extends Record<string, string>> = Record<SupportedLang, Locale>;

const formatTemplate = (template: string, vars?: Record<string, string | number>) => {
  if (!vars) return template;
  return Object.keys(vars).reduce((acc, key) => {
    const value = vars[key];
    return acc.replace(new RegExp(`{${key}}`, 'g'), String(value));
  }, template);
};

export const resolveLang = (code?: string): SupportedLang => {
  const normalized = (code || '').toLowerCase();
  if (normalized.startsWith('fa')) return 'fa';
  if (normalized.startsWith('en')) return 'en';
  if (normalized.startsWith('ar')) return 'ar';
  return 'fa';
};

export const createTranslatorFactory = <Locale extends Record<string, string>>(
  localeBundles: TranslationBundles<Locale>,
) => {
  return (lang: SupportedLang) => {
    const locale = localeBundles[lang] ? lang : 'fa';
    const fallbackLocale = localeBundles.en ? 'en' : locale;
    return (key: keyof Locale & string, vars?: Record<string, string | number>) => {
      const template =
        localeBundles[locale][key] ??
        localeBundles[fallbackLocale][key] ??
        key;
      return formatTemplate(template, vars);
    };
  };
};
