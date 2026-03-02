const adminPath = '/area55';

export const resolveAdminBasePath = (): string => {
  const rawBase = import.meta.env.BASE_URL ?? '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;

  if (normalizedBase && normalizedBase !== '/') {
    return normalizedBase;
  }

  if (typeof window !== 'undefined') {
    const path = window.location.pathname;
    if (path === adminPath || path.startsWith(`${adminPath}/`)) {
      return adminPath;
    }
  }

  return '';
};

export const resolveRouterBasename = (): string | undefined => {
  const base = resolveAdminBasePath();
  return base || undefined;
};
