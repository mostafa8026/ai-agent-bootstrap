import { resolveBackendUrl } from './api';

export const resolveActivityImage = (image?: string | null): string | null => {
  if (!image) return null;
  const trimmed = image.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:')) return trimmed;
  if (trimmed.startsWith('http')) return trimmed;
  if (trimmed.startsWith('/uploads/')) {
    return resolveBackendUrl(trimmed) ?? trimmed;
  }
  return `data:image/png;base64,${trimmed}`;
};
