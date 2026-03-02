import { RBAC_PERMISSIONS, type RbacPermission } from '@app/utils';
import {
  PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { API_BASE } from '../shared/api';

export type AuthRole = {
  id: number;
  key: string;
  name: string;
  description?: string;
  permissions: RbacPermission[];
};

export type AuthenticatedUser = {
  id: number;
  telegramId: number;
  username?: string;
  displayName?: string;
  photoUrl?: string | null;
  authUsername?: string;
  roles: AuthRole[];
  permissions: RbacPermission[];
};

type AuthContextValue = {
  user: AuthenticatedUser | null;
  token: string | null;
  refreshToken: string | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  refresh: () => Promise<string | null>;
  hasPermission: (permission?: RbacPermission | RbacPermission[]) => boolean;
};

const TOKEN_STORAGE_KEY = 'admin-token';
const REFRESH_STORAGE_KEY = 'admin-refresh-token';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

type AuthResponse = {
  token?: string;
  refreshToken?: string;
  user?: AuthenticatedUser;
};

async function fetchProfile(token: string) {
  const response = await fetch(`${API_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error('Invalid session');
  }
  const body = (await response.json()) as { user?: AuthenticatedUser };
  return body.user ?? null;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [token, setToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  });
  const [refreshToken, setRefreshToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(REFRESH_STORAGE_KEY);
  });
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setToken(null);
    setRefreshToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(REFRESH_STORAGE_KEY);
    }
  }, []);

  const persistTokens = useCallback(
    (nextToken: string, nextRefreshToken: string) => {
      setToken(nextToken);
      setRefreshToken(nextRefreshToken);
      if (typeof window !== 'undefined') {
        localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
        localStorage.setItem(REFRESH_STORAGE_KEY, nextRefreshToken);
      }
    },
    [],
  );

  const refresh = useCallback(async () => {
    if (!refreshToken) {
      clearSession();
      return null;
    }
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) {
        throw new Error('Unable to refresh session');
      }
      const body = (await response.json()) as AuthResponse;
      if (!body.token || !body.refreshToken) {
        throw new Error('Invalid refresh response');
      }
      persistTokens(body.token, body.refreshToken);
      if (body.user) {
        setUser(body.user);
      } else {
        const profile = await fetchProfile(body.token);
        setUser(profile);
      }
      return body.token;
    } catch {
      clearSession();
      return null;
    }
  }, [clearSession, persistTokens, refreshToken]);

  useEffect(() => {
    const bootstrap = async () => {
      if (token) {
        try {
          const profile = await fetchProfile(token);
          setUser(profile);
        } catch {
          await refresh();
        } finally {
          setLoading(false);
        }
        return;
      }

      if (refreshToken) {
        await refresh();
      }
      setLoading(false);
    };
    void bootstrap();
  }, [refresh, refreshToken, token]);

  const login = useCallback(
    async (username: string, password: string) => {
      try {
        const response = await fetch(`${API_BASE}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        if (!response.ok) {
          const text = await response.text();
          return { success: false, error: text || 'Unable to login' };
        }
        const body = (await response.json()) as AuthResponse;
        if (!body.token || !body.refreshToken || !body.user) {
          return { success: false, error: 'Invalid response from server' };
        }
        persistTokens(body.token, body.refreshToken);
        setUser(body.user);
        return { success: true };
      } catch (error) {
        return { success: false, error: (error as Error).message };
      }
    },
    [persistTokens],
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const hasPermission = useCallback(
    (permission?: RbacPermission | RbacPermission[]) => {
      if (!permission) return true;
      if (!user?.permissions?.length) return false;
      const list = Array.isArray(permission) ? permission : [permission];
      const permissions = user.permissions ?? [];
      if (permissions.includes(RBAC_PERMISSIONS.AdminAll)) return true;
      return list.some((perm) => permissions.includes(perm));
    },
    [user],
  );

  const value = useMemo(
    () => ({
      user,
      token,
      refreshToken,
      loading,
      login,
      logout,
      refresh,
      hasPermission,
    }),
    [hasPermission, loading, login, logout, refresh, refreshToken, token, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
