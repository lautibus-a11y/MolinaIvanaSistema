import { Errors } from './errors.js';

/**
 * Utilidades de validación y parsing seguro de JSON.
 */
export async function readJsonBody(request) {
  const contentType = request.headers.get('Content-Type') || '';
  if (!contentType.includes('application/json')) {
    throw Errors.badRequest('Se esperaba Content-Type: application/json');
  }
  try {
    const data = await request.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw Errors.badRequest('El cuerpo de la solicitud debe ser un objeto JSON');
    }
    return data;
  } catch (err) {
    if (err.status) throw err;
    throw Errors.badRequest('JSON inválido en el cuerpo de la solicitud');
  }
}

export function requireString(value, field, { min = 1, max = 500 } = {}) {
  if (typeof value !== 'string') {
    throw Errors.unprocessable(`El campo "${field}" es obligatorio`, { field });
  }
  const trimmed = value.trim();
  if (trimmed.length < min) {
    throw Errors.unprocessable(`El campo "${field}" debe tener al menos ${min} caracteres`, { field });
  }
  if (trimmed.length > max) {
    throw Errors.unprocessable(`El campo "${field}" no puede superar ${max} caracteres`, { field });
  }
  return trimmed;
}

export function optionalString(value, { max = 2000 } = {}) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

export function optionalNumber(value, field, { min = 0, max = 1e12, allowNull = true } = {}) {
  if (value === undefined || value === null || value === '') {
    return allowNull ? null : 0;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw Errors.unprocessable(`El campo "${field}" debe ser un número válido entre ${min} y ${max}`, { field });
  }
  return n;
}

export function requireEnum(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw Errors.unprocessable(`Valor inválido para "${field}". Permitidos: ${allowed.join(', ')}`, { field });
  }
  return value;
}

export function validateEmail(email, { required = false } = {}) {
  const trimmed = String(email || '').trim().toLowerCase();
  if (!trimmed) {
    if (required) {
      throw Errors.unprocessable('El correo electrónico es obligatorio', { field: 'email' });
    }
    return '';
  }
  const re = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
  if (trimmed.length > 160 || trimmed.includes('..') || !re.test(trimmed)) {
    throw Errors.unprocessable('Ingresá un correo electrónico válido (ej. nombre@dominio.com)', { field: 'email' });
  }
  return trimmed;
}

export function requirePhone(value, field) {
  const trimmed = String(value || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 18) {
    throw Errors.unprocessable(`El campo "${field}" es obligatorio y debe tener al menos 7 dígitos`, { field });
  }
  return trimmed;
}

