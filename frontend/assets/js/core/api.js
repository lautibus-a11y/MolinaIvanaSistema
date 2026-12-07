/**
 * Cliente HTTP centralizado para comunicación con Cloudflare Worker.
 * Incluye cookies HttpOnly (credentials: 'include') y protección CSRF.
 */
const DEFAULT_LOCAL_API = 'http://127.0.0.1:8787';

function resolveApiBase() {
  if (window.__INMO_API_BASE__) return window.__INMO_API_BASE__.replace(/\/$/, '');
  const { hostname, port } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '8788') {
    return DEFAULT_LOCAL_API;
  }
  return '';
}

export const API_BASE = resolveApiBase();

let csrfToken = null;
const GET_CACHE_TTL_MS = 25_000;
const getCache = new Map();
const inFlightGets = new Map();

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export function clearApiCache() {
  getCache.clear();
}

export function getApiUrl(path) {
  return `${API_BASE}${path}`;
}

export async function apiRequest(path, { method = 'GET', body = null, isFormData = false, noCache = false } = {}) {
  const upper = method.toUpperCase();

  // Caché rápida en memoria para GET (invalidada automáticamente ante cualquier mutación)
  if (upper === 'GET' && !noCache) {
    const hit = getCache.get(path);
    if (hit && Date.now() - hit.ts < GET_CACHE_TTL_MS) {
      return structuredClone(hit.data);
    }
    if (inFlightGets.has(path)) {
      return structuredClone(await inFlightGets.get(path));
    }
  } else if (upper !== 'GET') {
    getCache.clear();
  }

  const headers = {};
  if (!isFormData && body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(upper)) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const runFetch = async () => {
    const res = await fetch(getApiUrl(path), {
      method: upper,
      credentials: 'include',
      headers,
      body: body === null ? undefined : isFormData ? body : JSON.stringify(body),
    });

    if (res.status === 204) return null;

    const contentType = res.headers.get('Content-Type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      const message = data?.error?.message || `Error HTTP ${res.status}`;
      const err = new Error(message);
      err.status = res.status;
      err.code = data?.error?.code || 'API_ERROR';
      err.details = data?.error?.details || null;
      throw err;
    }

    if (upper === 'GET' && !noCache) {
      getCache.set(path, { data, ts: Date.now() });
    }
    return data;
  };

  if (upper === 'GET' && !noCache) {
    const promise = runFetch().finally(() => inFlightGets.delete(path));
    inFlightGets.set(path, promise);
    return structuredClone(await promise);
  }

  return runFetch();
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body }),
  patch: (path, body) => apiRequest(path, { method: 'PATCH', body }),
  delete: (path) => apiRequest(path, { method: 'DELETE' }),
  upload: (path, formData) => apiRequest(path, { method: 'POST', body: formData, isFormData: true }),
};

