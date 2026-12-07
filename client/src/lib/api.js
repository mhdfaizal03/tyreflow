const TOKEN_KEY = 'tyreflow_token';
const API_ROOT = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API_BASE = `${API_ROOT}/api/v1`;
const GET_CACHE_TTL_MS = 8000;

const getCache = new Map();
const inFlightGets = new Map();
let cacheGeneration = 0;

export function clearApiCache() {
  cacheGeneration += 1;
  getCache.clear();
  inFlightGets.clear();
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  clearApiCache();
}

async function request(path, options = {}) {
  const token = getToken();
  const method = (options.method || 'GET').toUpperCase();
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const headers = { ...(options.headers || {}) };
  const isFormData = options.body instanceof FormData;
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const timeoutMs = options.timeoutMs ?? (isFormData || options.rawResponse ? 60000 : 15000);
  const controller = !options.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      method,
      headers,
      signal: options.signal || controller?.signal,
      body: isFormData ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    if (options.rawResponse) {
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 401 && !path.startsWith('/auth/')) {
          setToken(null);
          clearApiCache();
          window.dispatchEvent(new CustomEvent('tyreflow:unauthorized'));
        }
        const err = new Error(errData.error || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
      }
      return res;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && !path.startsWith('/auth/')) {
        setToken(null);
        clearApiCache();
        window.dispatchEvent(new CustomEvent('tyreflow:unauthorized'));
      }
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Server took too long to respond. Please retry.');
    }
    throw err;
  } finally {
    if (timerId) clearTimeout(timerId);
    if (isMutation) {
      clearApiCache();
    }
  }
}

function cachedGet(path, { fresh = false } = {}) {
  const token = getToken();
  const tokenScope = token ? token.slice(-24) : 'anon';
  const cacheKey = `${tokenScope}:${path}`;

  if (!fresh) {
    const cached = getCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.data);
    }
    const pending = inFlightGets.get(cacheKey);
    if (pending) {
      return pending;
    }
  }

  const gen = cacheGeneration;
  const promise = request(path, { method: 'GET' })
    .then((data) => {
      if (gen === cacheGeneration) {
        getCache.set(cacheKey, { expiresAt: Date.now() + GET_CACHE_TTL_MS, data });
      }
      return data;
    })
    .finally(() => {
      if (inFlightGets.get(cacheKey) === promise) {
        inFlightGets.delete(cacheKey);
      }
    });

  if (!fresh) {
    inFlightGets.set(cacheKey, promise);
  }
  return promise;
}

export const api = {
  get: (path, options) => cachedGet(path, options),
  post: (path, body) => request(path, { method: 'POST', body }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  del: (path) => request(path, { method: 'DELETE' }),
  upload: (path, formData) => request(path, { method: 'POST', body: formData }),
  download: async (path, filename) => {
    const res = await request(path, { method: 'GET', rawResponse: true });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};
