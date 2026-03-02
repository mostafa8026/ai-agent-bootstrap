export const API_BASE =
  import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:3000/api';

export const backendBaseUrl = API_BASE.replace(/\/api$/, '');

export const resolveBackendUrl = (path?: string | null): string | null => {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${backendBaseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
};
