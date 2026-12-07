import {
  applyBootstrapData,
  clearDetailCache,
  getCachedDetail,
  patchLocalMutation,
  resolveFromLocalStore,
  setCachedDetail,
} from './localStore.js';

/**
 * Cliente HTTP centralizado para comunicación con Cloudflare Worker.
 * - Lecturas de listados, Dashboard y Reportes se resuelven en 0 ms desde localStore (hidratado por /api/bootstrap).
 * - Fichas individuales detalladas se cachean tras la primera apertura.
 * - Toda escritura (POST/PUT/PATCH/DELETE/upload) pasa siempre por el Worker -> R2 y sincroniza localStore al instante.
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

export function getApiUrl(path) {
  return `${API_BASE}${path}`;
}

async function rawFetch(path, { method = 'GET', body = null, isFormData = false } = {}) {
  const headers = {};
  if (!isFormData && body !== null) {
    headers['Content-Type'] = 'application/json';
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

let bootstrapInFlight = null;

/**
 * Descarga el snapshot inicial (o refresca tras una escritura / cambio de pestaña).
 */
export async function hydrateBootstrap() {
  if (bootstrapInFlight) return bootstrapInFlight;
  bootstrapInFlight = rawFetch('/api/bootstrap', { method: 'GET' })
    .then((data) => {
      applyBootstrapData(data);
      return data;
    })
    .finally(() => {
      bootstrapInFlight = null;
    });
  return bootstrapInFlight;
}

export async function apiRequest(path, { method = 'GET', body = null, isFormData = false } = {}) {
  const upper = method.toUpperCase();

  if (upper === 'GET') {
    const localHit = resolveFromLocalStore(path);
    if (localHit !== undefined) return localHit;

    const detailHit = getCachedDetail(path);
    if (detailHit !== null) return detailHit;

    const data = await rawFetch(path, { method: 'GET' });
    if (path !== '/api/settings') {
      setCachedDetail(path, data);
    }
    return structuredClone(data);
  }

  // Escritura real en Worker -> R2 + actualización inmediata en memoria (0 ms, sin bloquear en /api/bootstrap)
  const result = await rawFetch(path, { method: upper, body, isFormData });
  const fullyPatched = patchLocalMutation(upper, path, result);
  if (!fullyPatched) {
    // Refresco en segundo plano cuando la operación puede afectar otras entidades (ej. Operaciones -> Propiedad)
    hydrateBootstrap().catch(() => {});
  }
  return result;
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body }),
  patch: (path, body) => apiRequest(path, { method: 'PATCH', body }),
  delete: (path) => apiRequest(path, { method: 'DELETE' }),
  upload: (path, formData) => apiRequest(path, { method: 'POST', body: formData, isFormData: true }),
  uploadPut: (path, formData) => apiRequest(path, { method: 'PUT', body: formData, isFormData: true }),
};
