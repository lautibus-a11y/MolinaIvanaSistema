import { Errors } from '../utils/errors.js';
import { randomTokenHex, sha256Hex, timingSafeEqual } from '../services/crypto.js';
import { nowIso } from '../utils/id.js';

const SESSION_COOKIE = 'inmo_session';

export function parseCookies(request) {
  const header = request.headers.get('Cookie') || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function buildSessionCookie(token, request, env, maxAgeSeconds) {
  const url = new URL(request.url);
  const isHttps = url.protocol === 'https:' || env.ENVIRONMENT === 'production';
  const sameSite = isHttps ? 'None' : 'Lax';
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(request, env) {
  return buildSessionCookie('', request, env, 0);
}

export async function createSession(repo, user, env) {
  const rawToken = randomTokenHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const csrfToken = randomTokenHex(24);
  const ttlHours = Number(env.SESSION_TTL_HOURS || 24);
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

  const session = {
    tokenHash,
    userId: user.id,
    csrfToken,
    createdAt: nowIso(),
    expiresAt,
  };

  await repo.putJson(`data/sessions/${tokenHash}.json`, session);
  return { rawToken, session, maxAgeSeconds: ttlHours * 3600 };
}

export async function revokeSession(repo, request) {
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken);
  await repo.deleteKey(`data/sessions/${tokenHash}.json`);
}

export async function authenticateRequest(request, repo) {
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const session = await repo.getJson(`data/sessions/${tokenHash}.json`, null);
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await repo.deleteKey(`data/sessions/${tokenHash}.json`);
    return null;
  }

  const user = await repo.getEntity('users', session.userId);
  if (!user || user.active === false) {
    return null;
  }

  return { user, session };
}

export function verifyCsrf(request, session) {
  const method = request.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return;
  const headerToken = request.headers.get('X-CSRF-Token') || '';
  if (!session || !timingSafeEqual(headerToken, session.csrfToken)) {
    throw Errors.forbidden('Token CSRF inválido o ausente');
  }
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return safe;
}

