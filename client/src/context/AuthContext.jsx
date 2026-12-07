import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState('');

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    setBootError('');
    try {
      const status = await api.get('/auth/status', { fresh: true });
      setNeedsSetup(Boolean(status.needsSetup));
      if (status.needsSetup) {
        setToken(null);
        setUser(null);
        setProfile(null);
        return;
      }
      if (getToken()) {
        const me = await api.get('/auth/me', { fresh: true });
        setUser(me.user);
        setProfile(me.profile);
      } else {
        setUser(null);
      }
    } catch (err) {
      if (err?.status === 401) {
        setToken(null);
        setUser(null);
        setProfile(null);
      } else {
        setBootError(err?.message || 'Unable to connect to TyreFlow API server.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    const onUnauthorized = () => {
      setToken(null);
      setUser(null);
      setProfile(null);
    };
    window.addEventListener('tyreflow:unauthorized', onUnauthorized);
    return () => window.removeEventListener('tyreflow:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (mobile, password) => {
    const res = await api.post('/auth/login', { mobile, password });
    setToken(res.token);
    const me = await api.get('/auth/me');
    setUser(me?.user || res.user);
    setProfile(me?.profile || res.profile);
    setNeedsSetup(false);
    return me;
  }, []);

  const setupOwner = useCallback(async (payload) => {
    const res = await api.post('/auth/setup', payload);
    setToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    setNeedsSetup(false);
    return res;
  }, []);

  const registerCompany = useCallback(async (payload) => {
    const res = await api.post('/auth/register-company', payload);
    setToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    setNeedsSetup(false);
    return res;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setProfile(null);
  }, []);

  const can = useCallback(
    (permKey) => {
      if (!user) return false;
      if (user.role === 'Owner') return true;
      return Boolean(user.permissions?.[permKey]);
    },
    [user]
  );

  const refreshProfile = useCallback(async () => {
    const res = await api.get('/settings/profile');
    setProfile(res.profile);
    return res.profile;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        needsSetup,
        loading,
        bootError,
        clearBootError: () => setBootError(''),
        login,
        setupOwner,
        registerCompany,
        logout,
        can,
        refreshAuth,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
