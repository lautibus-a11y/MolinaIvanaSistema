/**
 * Utilidades de respuesta HTTP consistentes y cabeceras CORS/Seguridad.
 */
export function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const allowOrigin =
    origin && (allowed.includes(origin) || (env.ENVIRONMENT !== 'production' && isLocalhost))
      ? origin
      : allowed[0] || origin || '*';

  const headers = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-CSRF-Token',
    'Access-Control-Max-Age': '86400',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };

  if (allowOrigin !== '*') {
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Vary'] = 'Origin';
  }
  return headers;
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function errorResponse(err, extraHeaders = {}) {
  const status = err?.status || 500;
  const code = err?.code || 'INTERNAL_ERROR';
  const message = status >= 500 ? 'Error interno del servidor' : err.message;
  const body = { error: { code, message } };
  if (err?.details) body.error.details = err.details;
  if (status >= 500) {
    console.error('[Worker Error]', err);
  }
  return jsonResponse(body, status, extraHeaders);
}

