import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

/**
 * Emulación fiel en memoria de Cloudflare R2Bucket (incluyendo onlyIf.etagMatches).
 */
class MemoryR2Bucket {
  constructor() {
    this.store = new Map();
    this.seq = 0;
  }

  async get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    const bytes = entry.bytes;
    return {
      key,
      etag: entry.etag,
      httpEtag: entry.etag,
      size: bytes.byteLength,
      httpMetadata: entry.httpMetadata,
      customMetadata: entry.customMetadata,
      body: bytes,
      async text() {
        return new TextDecoder().decode(bytes);
      },
      async arrayBuffer() {
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      },
    };
  }

  async put(key, value, options = {}) {
    const existing = this.store.get(key);
    if (options?.onlyIf?.etagMatches) {
      if (!existing || existing.etag !== options.onlyIf.etagMatches) {
        return null; // Precondition failed
      }
    }
    let bytes;
    if (typeof value === 'string') {
      bytes = new TextEncoder().encode(value);
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value);
    } else if (ArrayBuffer.isView(value)) {
      bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else {
      bytes = new TextEncoder().encode(String(value));
    }
    const etag = `etag-${++this.seq}`;
    this.store.set(key, {
      bytes,
      etag,
      uploaded: new Date().toISOString(),
      httpMetadata: options.httpMetadata || {},
      customMetadata: options.customMetadata || {},
    });
    return { key, etag };
  }

  async delete(key) {
    this.store.delete(key);
  }

  async list({ prefix = '' } = {}) {
    const objects = [];
    for (const [key, entry] of this.store.entries()) {
      if (key.startsWith(prefix)) {
        objects.push({ key, size: entry.bytes.byteLength, uploaded: entry.uploaded });
      }
    }
    return { objects, truncated: false };
  }
}

function createClient(env) {
  let cookie = '';
  let csrfToken = '';

  async function req(method, path, { body = null, formData = null, omitCsrf = false } = {}) {
    const headers = new Headers();
    if (cookie) headers.set('Cookie', cookie);
    if (!omitCsrf && csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      headers.set('X-CSRF-Token', csrfToken);
    }
    let payload;
    if (formData) {
      payload = formData;
    } else if (body !== null) {
      headers.set('Content-Type', 'application/json');
      payload = JSON.stringify(body);
    }
    const request = new Request(`http://127.0.0.1:8787${path}`, {
      method,
      headers,
      body: payload,
    });
    const res = await worker.fetch(request, env);
    const setCookie = res.headers.get('Set-Cookie');
    if (setCookie) {
      cookie = setCookie.split(';')[0];
    }
    const ct = res.headers.get('Content-Type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
    if (data?.csrfToken) csrfToken = data.csrfToken;
    return { status: res.status, data, headers: res.headers };
  }

  return { req, setCookie: (c) => (cookie = c), setCsrf: (t) => (csrfToken = t) };
}

test('Flujo integral: Acceso directo, CRUD, Reglas de negocio, Concurrencia, Media y Backups', async () => {
  const bucket = new MemoryR2Bucket();
  const env = { INMO_BUCKET: bucket, ENVIRONMENT: 'development', ALLOWED_ORIGIN: 'http://127.0.0.1:8788' };
  const admin = createClient(env);

  // 1. Acceso directo sin login ni pantalla de setup
  let r = await admin.req('GET', '/api/auth/status');
  assert.equal(r.status, 200);
  assert.equal(r.data.needsSetup, false);
  assert.equal(r.data.authenticated, true);
  assert.equal(r.data.user.role, 'admin');

  // 2. Flexibilidad en Cliente: permite guardar con pocos datos y texto libre en correo
  r = await admin.req('POST', '/api/clients', {
    body: { fullName: 'Contacto Rápido', email: 'sin correo todavia' },
  });
  assert.equal(r.status, 201);
  await admin.req('DELETE', `/api/clients/${r.data.item.id}`);

  // 2b. Crear Cliente completo (propietario + vendedor sin duplicar)
  r = await admin.req('POST', '/api/clients', {
    body: {
      fullName: 'Carlos Gómez',
      dni: '30111222',
      phone: '+54 11 5555-1234',
      whatsapp: '+54 9 11 5555-1234',
      email: 'carlos@ejemplo.com',
      address: 'Av. Cabildo 1500, CABA',
      roles: ['propietario', 'vendedor'],
    },
  });
  assert.equal(r.status, 201);
  const ownerId = r.data.item.id;

  // 4b. DNI duplicado rechazado
  r = await admin.req('POST', '/api/clients', {
    body: {
      fullName: 'Otro Cliente',
      dni: '30111222',
      phone: '+54 11 5555-0000',
      whatsapp: '+54 9 11 5555-0000',
      email: 'otro@ejemplo.com',
      address: 'Av. Santa Fe 2000',
      roles: ['comprador'],
    },
  });
  assert.equal(r.status, 409);

  // 4c. Crear cliente comprador
  r = await admin.req('POST', '/api/clients', {
    body: {
      fullName: 'Sofía Ruiz',
      dni: '35999888',
      phone: '+54 11 4444-8888',
      whatsapp: '+54 9 11 4444-8888',
      email: 'sofia@ejemplo.com',
      address: 'Av. Rivadavia 14600, Ramos Mejía',
      roles: ['comprador'],
    },
  });
  assert.equal(r.status, 201);
  const buyerId = r.data.item.id;

  // 5. Crear Propiedad
  r = await admin.req('POST', '/api/properties', {
    body: {
      title: 'Departamento 3 ambientes con balcón',
      type: 'departamento',
      operationType: 'venta',
      price: 150000,
      currency: 'USD',
      address: 'Av. Cabildo 1500',
      city: 'Buenos Aires',
      province: 'CABA',
      rooms: 3,
      bedrooms: 2,
      bathrooms: 2,
      ownerId,
      status: 'disponible',
    },
  });
  assert.equal(r.status, 201);
  const prop = r.data.item;
  assert.equal(prop.code, 'PROP-0001');
  assert.equal(prop.version, 1);

  // 5b. Control de concurrencia optimista (expectedVersion obsoleto -> 409)
  r = await admin.req('PUT', `/api/properties/${prop.id}`, {
    body: { price: 155000, expectedVersion: 99 },
  });
  assert.equal(r.status, 409);

  // 5c. Subida múltiple de fotos a R2, servir imagen y elegir principal
  const fd = new FormData();
  fd.append('files', new File([new Uint8Array([137, 80, 78, 71])], 'frente.png', { type: 'image/png' }));
  fd.append('files', new File([new Uint8Array([137, 80, 78, 71])], 'living.png', { type: 'image/png' }));
  r = await admin.req('POST', `/api/properties/${prop.id}/media`, { formData: fd });
  assert.equal(r.status, 201);
  assert.equal(r.data.item.photos.length, 2);
  assert.equal(r.data.item.photos[0].isPrimary, true);

  const secondPhotoId = r.data.item.photos[1].id;
  r = await admin.req('PATCH', `/api/properties/${prop.id}/media/${secondPhotoId}/primary`, { body: {} });
  assert.equal(r.status, 200);
  assert.equal(r.data.item.photos[1].isPrimary, true);

  r = await admin.req('GET', `/api/properties/${prop.id}/media/${secondPhotoId}`);
  assert.equal(r.status, 200);

  // 5d. Nota manual en el historial de la propiedad
  r = await admin.req('POST', `/api/properties/${prop.id}/history`, {
    body: { detail: 'Se verificaron planos aprobados con el propietario' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.item.history[0].action, 'note');

  // 6. Regla de negocio: No se puede reservar propiedad sin operación activa
  r = await admin.req('PATCH', `/api/properties/${prop.id}/status`, { body: { status: 'reservada' } });
  assert.equal(r.status, 409);

  // 7. Operaciones: crear, pasar a reservada (sincroniza propiedad), luego concretada (marca vendida)
  r = await admin.req('POST', '/api/operations', {
    body: {
      propertyId: prop.id,
      clientId: buyerId,
      operationType: 'venta',
      agreedPrice: 145000,
      currency: 'USD',
      commissionPercent: 3,
      status: 'en_negociacion',
    },
  });
  assert.equal(r.status, 201);
  const op = r.data.item;
  assert.equal(op.code, 'OP-0001');
  assert.equal(op.commissionAmount, 4350);

  r = await admin.req('PATCH', `/api/operations/${op.id}/status`, {
    body: { status: 'reservada', note: 'Seña recibida' },
  });
  assert.equal(r.status, 200);

  // Verificar que la propiedad pasó automáticamente a reservada
  r = await admin.req('GET', `/api/properties/${prop.id}`);
  assert.equal(r.data.item.status, 'reservada');

  // Concretar operación -> propiedad pasa a vendida
  r = await admin.req('PATCH', `/api/operations/${op.id}/status`, {
    body: { status: 'concretada', note: 'Escritura firmada' },
  });
  assert.equal(r.status, 200);

  r = await admin.req('GET', `/api/properties/${prop.id}`);
  assert.equal(r.data.item.status, 'vendida');

  // 7b. Regla de negocio: no se puede abrir nueva operación sobre propiedad vendida
  r = await admin.req('POST', '/api/operations', {
    body: { propertyId: prop.id, clientId: buyerId, operationType: 'venta', agreedPrice: 140000 },
  });
  assert.equal(r.status, 409);

  // 7c. Reapertura controlada de propiedad vendida -> disponible con motivo/confirmación
  r = await admin.req('PATCH', `/api/properties/${prop.id}/status`, {
    body: { status: 'disponible' },
  });
  assert.equal(r.status, 409);

  r = await admin.req('PATCH', `/api/properties/${prop.id}/status`, {
    body: { status: 'disponible', forceReopen: true, reason: 'Venta cancelada por comprador' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.item.status, 'disponible');

  // Volverla a vendida para mantener consistencia con las aserciones siguientes del test
  r = await admin.req('PATCH', `/api/properties/${prop.id}/status`, {
    body: { status: 'vendida' },
  });
  assert.equal(r.status, 200);

  // 8. Integridad referencial: no se puede eliminar propiedad con operaciones ni cliente propietario
  r = await admin.req('DELETE', `/api/properties/${prop.id}`);
  assert.equal(r.status, 409);

  r = await admin.req('DELETE', `/api/clients/${ownerId}`);
  assert.equal(r.status, 409);

  // 9. Interesados, Visitas, Tareas, Finanzas, Documentos
  r = await admin.req('POST', '/api/interested', {
    body: { fullName: 'Juan Pérez', operationType: 'alquiler', budgetMax: 800, currency: 'USD', propertyIds: [prop.id] },
  });
  assert.equal(r.status, 201);

  r = await admin.req('POST', '/api/visits', {
    body: { title: 'Visita inicial', propertyId: prop.id, clientId: buyerId, date: '2026-12-10', startTime: '15:00' },
  });
  assert.equal(r.status, 201);

  r = await admin.req('POST', '/api/tasks', {
    body: { title: 'Solicitar informe de dominio', priority: 'alta', dueDate: '2026-12-08' },
  });
  assert.equal(r.status, 201);

  r = await admin.req('POST', '/api/finances', {
    body: { type: 'ingreso', category: 'comision', amount: 4350, currency: 'USD', description: 'Comisión OP-0001', operationId: op.id },
  });
  assert.equal(r.status, 201);

  const docFd = new FormData();
  docFd.append('file', new File([new TextEncoder().encode('%PDF-1.4 test')], 'boleto.pdf', { type: 'application/pdf' }));
  docFd.append('title', 'Boleto de compraventa');
  docFd.append('category', 'contrato');
  docFd.append('propertyId', prop.id);
  r = await admin.req('POST', '/api/documents', { formData: docFd });
  assert.equal(r.status, 201);
  const docId = r.data.item.id;

  r = await admin.req('GET', `/api/documents/${docId}/download`);
  assert.equal(r.status, 200);

  r = await admin.req('GET', `/api/documents/${docId}/preview`);
  assert.equal(r.status, 200);

  // Documento creado desde el editor tipo Word (text/html) + edición PUT
  const wordFd = new FormData();
  wordFd.append('file', new File(['<html><body><h1>Reserva</h1></body></html>'], 'reserva.html', { type: 'text/html' }));
  wordFd.append('title', 'Boleto de reserva');
  wordFd.append('category', 'reserva');
  r = await admin.req('POST', '/api/documents', { formData: wordFd });
  assert.equal(r.status, 201);
  const wordDocId = r.data.item.id;

  const editWordFd = new FormData();
  editWordFd.append('file', new File(['<html><body><h1>Reserva Actualizada</h1></body></html>'], 'reserva.html', { type: 'text/html' }));
  editWordFd.append('title', 'Boleto de reserva v2');
  r = await admin.req('PUT', `/api/documents/${wordDocId}`, { formData: editWordFd });
  assert.equal(r.status, 200);
  assert.equal(r.data.item.title, 'Boleto de reserva v2');

  // 10. Dashboard, Reportes y Bootstrap reflejan datos reales
  r = await admin.req('GET', '/api/dashboard');
  assert.equal(r.status, 200);
  assert.equal(r.data.kpis.totalProperties, 1);
  assert.equal(r.data.kpis.soldProperties, 1);
  assert.equal(r.data.kpis.totalClients, 2);

  r = await admin.req('GET', '/api/bootstrap');
  assert.equal(r.status, 200);
  assert.equal(r.data.auth.authenticated, true);
  assert.equal(r.data.entities.properties.length, 1);
  assert.equal(r.data.entities.clients.length, 2);
  assert.equal(r.data.entities.operations.length, 1);

  r = await admin.req('GET', '/api/reports');
  assert.equal(r.status, 200);
  assert.equal(r.data.operationsSummary.completed, 1);
  assert.equal(r.data.commissionsByCurrency.USD, 4350);

  // 11. Crear usuario agente en Configuración
  r = await admin.req('POST', '/api/users', {
    body: { fullName: 'Agente Uno', email: 'agente@inmo.test', password: 'PasswordAgente1', role: 'agente' },
  });
  assert.equal(r.status, 201);

  // 12. Backups en R2
  r = await admin.req('POST', '/api/settings/backups', { body: {} });
  assert.equal(r.status, 201);
  assert.equal(r.data.backup.counts.properties, 1);
});
