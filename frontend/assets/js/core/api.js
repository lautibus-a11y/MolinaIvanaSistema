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

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export function getApiUrl(path) {
  return `${API_BASE}${path}`;
}

export async function apiRequest(path, { method = 'GET', body = null, isFormData = false } = {}) {
  const headers = {};
  if (!isFormData && body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const res = await fetch(getApiUrl(path), {
    method,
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

  return data;
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body }),
  patch: (path, body) => apiRequest(path, { method: 'PATCH', body }),
  delete: (path) => apiRequest(path, { method: 'DELETE' }),
  upload: (path, formData) => apiRequest(path, { method: 'POST', body: formData, isFormData: true }),
};

