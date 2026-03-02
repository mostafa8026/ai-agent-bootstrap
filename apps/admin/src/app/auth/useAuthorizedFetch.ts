import { useCallback } from 'react';
import { useAuth } from './AuthProvider';

export function useAuthorizedFetch() {
  const { token, logout, refresh } = useAuth();

  return useCallback(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const attempt = async (accessToken?: string | null) => {
        const headers = new Headers(init?.headers ?? {});
        if (accessToken) {
          headers.set('Authorization', `Bearer ${accessToken}`);
        }
        return fetch(input, { ...init, headers });
      };

      let response = await attempt(token);
      if (response.status === 401 || response.status === 403) {
        const refreshedToken = await refresh();
        if (refreshedToken) {
          response = await attempt(refreshedToken);
        }
        if (response.status === 401 || response.status === 403) {
          logout();
          throw new Error('Unauthorized');
        }
      }
      return response;
    },
    [logout, refresh, token],
  );
}
