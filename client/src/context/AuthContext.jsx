import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearApiCache, getToken, setToken } from '../lib/api.js';
import { prefetchCommonRoutes } from '../lib/routePrefetch.js';

const AuthContext = createContext(null);
const SESSION_HINT_KEY = 'tyreflow_session_hint';

function readSessionHint() {
  try {
    const raw = localStorage.getItem(SESSION_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.user) return null;
    return { user: parsed.user, profile: parsed.profile || null };
  } catch {
    return null;
  }
}

function writeSessionHint(user, profile) {
  try {
    if (!user) {
      localStorage.removeItem(SESSION_HINT_KEY);
      return;
    }
    localStorage.setItem(SESSION_HINT_KEY, JSON.stringify({ user, profile: profile || null }));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function clearSessionHint() {
  try {
    localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const initialToken = getToken();
  const initialHint = initialToken ? readSessionHint() : null;
  if (!initialToken) {
    clearSessionHint();
  }

  const [user, setUser] = useState(initialHint?.user || null);
  const [profile, setProfile] = useState(initialHint?.profile || null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(Boolean(initialToken && !initialHint));
  const [bootError, setBootError] = useState('');

  const refreshAuth = useCallback(async () => {
    const token = getToken();
    const hint = token ? readSessionHint() : null;
    if (token && !hint) {
      setLoading(true);
    }
    setBootError('');

    try {
      if (token) {
        const me = await api.get('/auth/me', { fresh: true });
        setNeedsSetup(false);
        setUser(me.user);
        setProfile(me.profile);
        writeSessionHint(me.user, me.profile);
        prefetchCommonRoutes();
      } else {
        clearSessionHint();
        const status = await api.get('/auth/status', { fresh: true });
        setNeedsSetup(Boolean(status.needsSetup));
        if (status.needsSetup) {
          setToken(null);
          clearSessionHint();
          clearApiCache();
          setUser(null);
          setProfile(null);
        } else {
          setUser(null);
        }
      }
    } catch (err) {
      if (err?.status === 401) {
        setToken(null);
        clearSessionHint();
        clearApiCache();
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
      clearSessionHint();
      clearApiCache();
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
    const nextUser = me?.user || res.user;
    const nextProfile = me?.profile || res.profile;
    setUser(nextUser);
    setProfile(nextProfile);
    writeSessionHint(nextUser, nextProfile);
    setNeedsSetup(false);
    setBootError('');
    prefetchCommonRoutes();
    return me;
  }, []);

  const setupOwner = useCallback(async (payload) => {
    const res = await api.post('/auth/setup', payload);
    setToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    writeSessionHint(res.user, res.profile);
    setNeedsSetup(false);
    setBootError('');
    prefetchCommonRoutes();
    return res;
  }, []);

  const registerCompany = useCallback(async (payload) => {
    const res = await api.post('/auth/register-company', payload);
    setToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    writeSessionHint(res.user, res.profile);
    setNeedsSetup(false);
    setBootError('');
    prefetchCommonRoutes();
    return res;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    clearSessionHint();
    clearApiCache();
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
    setUser((curr) => {
      if (curr) writeSessionHint(curr, res.profile);
      return curr;
    });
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
