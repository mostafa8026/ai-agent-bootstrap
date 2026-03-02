export type SupportedLang = 'fa' | 'en' | 'ar';

export const normalizeLanguage = (
  code?: string | null,
  fallback?: SupportedLang | null,
): SupportedLang | null => {
  const normalized = (code || '').trim().toLowerCase();
  if (!normalized) return fallback ?? null;
  if (normalized.startsWith('ar')) return 'ar';
  if (normalized.startsWith('en')) return 'en';
  if (normalized.startsWith('fa')) return 'fa';
  return fallback ?? null;
};

export * from './rbac';
