import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authService } from '../services/index.js';
import { getAccessToken, setAccessToken, setRefreshToken, setOnUnauthorized } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organization, setOrganization] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setOrganization(null);
    setRole(null);
  }, []);

  const hydrateSession = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const profile = await authService.me();
      setUser(profile.user);
      setOrganization(profile.organization);
      setRole(profile.role);
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    setOnUnauthorized(clearSession);
    hydrateSession();
  }, [clearSession, hydrateSession]);

  const login = useCallback(async (credentials) => {
    const data = await authService.login(credentials);
    setAccessToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
    setOrganization(data.organization);
    setRole(data.role);
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await authService.register(payload);
    setAccessToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
    setOrganization(data.organization);
    setRole(data.role);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const hasRole = useCallback(
    (minRole) => {
      const ranks = { VIEWER: 1, DEVELOPER: 2, ADMIN: 3, OWNER: 4 };
      return (ranks[role] || 0) >= (ranks[minRole] || 99);
    },
    [role],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        setOrganization,
        role,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

