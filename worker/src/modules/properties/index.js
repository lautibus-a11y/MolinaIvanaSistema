import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import {
  optionalNumber,
  optionalString,
  readJsonBody,
  requireEnum,
  requireString,
} from '../../utils/validation.js';
import { generateId, nowIso, sanitizeFilename } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';
import { logAudit } from '../../services/audit.js';

export const PROPERTY_TYPES = [
  'casa',
  'departamento',
  'ph',
  'terreno',
  'local',
  'oficina',
  'galpon',
  'campo',
  'cochera',
  'otro',
];
export const OPERATION_TYPES = ['venta', 'alquiler', 'ambas'];
export const PROPERTY_STATUSES = [
  'borrador',
  'disponible',
  'reservada',
  'vendida',
  'alquilada',
  'suspendida',
  'retirada',
];

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

export function propertySummary(p) {
  const photos = Array.isArray(p.photos) ? p.photos : [];
  const primary = photos.find((ph) => ph.isPrimary) || photos[0] || null;
  return {
    id: p.id,
    code: p.code,
    title: p.title,
    type: p.type,
    operationType: p.operationType,
    price: p.price,
    currency: p.currency,
    rentPrice: p.rentPrice ?? null,
    rentCurrency: p.rentCurrency || 'ARS',
    address: p.address,
    city: p.city,
    province: p.province,
    totalArea: p.totalArea,
    coveredArea: p.coveredArea,
    rooms: p.rooms,
    bedrooms: p.bedrooms,
    bathrooms: p.bathrooms,
    garage: Boolean(p.garage),
    ownerId: p.ownerId || null,
    agentId: p.agentId || null,
    status: p.status,
    primaryPhotoId: primary ? primary.id : null,
    photoCount: photos.length,
    version: p.version,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

function getExtFromMime(mime, filename) {
  const map = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  };
  if (map[mime]) return map[mime];
  const parts = String(filename || '').split('.');
  return parts.length > 1 ? parts.pop().toLowerCase().slice(0, 6) : 'bin';
}

async function validateStatusChange(repo, current, nextStatus, { forceReopen = false, reason = '' } = {}) {
  if (current.status === nextStatus) return;

  // Regla: una propiedad vendida no debe volver a aparecer como disponible sin reapertura administrativa explícita
  if (current.status === 'vendida' && nextStatus === 'disponible' && !forceReopen) {
    throw Errors.conflict(
      'Una propiedad vendida no puede volver a estado disponible automáticamente. Indicá un motivo de reapertura si corresponde.'
    );
  }

  // Regla: una propiedad alquilada no debe ofrecerse como disponible para alquiler mientras esté alquilada sin finalizar/reabrir
  if (current.status === 'alquilada' && nextStatus === 'disponible' && !forceReopen) {
    const ops = await repo.listEntity('operations');
    const activeRent = ops.find(
      (o) => o.propertyId === current.id && o.operationType === 'alquiler' && o.status === 'concretada'
    );
    if (activeRent && !reason) {
      throw Errors.conflict(
        'Esta propiedad figura como alquilada. Confirmá la finalización del alquiler o indicá el motivo del cambio.'
      );
    }
  }

  // Regla: una propiedad reservada debe tener una operación o reserva relacionada
  if (nextStatus === 'reservada') {
    const ops = await repo.listEntity('operations');
    const hasActiveOp = ops.some(
      (o) => o.propertyId === current.id && !['cancelada', 'concretada'].includes(o.status)
    );
    if (!hasActiveOp) {
      throw Errors.conflict(
        'Para marcar una propiedad como reservada debe existir una operación o reserva activa relacionada. Creala desde el módulo Operaciones.'
      );
    }
  }
}

export async function handleProperties(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/properties\/([^/]+)$/);
  const statusMatch = path.match(/^\/api\/properties\/([^/]+)\/status$/);
  const historyMatch = path.match(/^\/api\/properties\/([^/]+)\/history$/);
  const mediaUploadMatch = path.match(/^\/api\/properties\/([^/]+)\/media$/);
  const mediaReorderMatch = path.match(/^\/api\/properties\/([^/]+)\/media\/reorder$/);
  const mediaItemMatch = path.match(/^\/api\/properties\/([^/]+)\/media\/([^/]+)$/);
  const mediaPrimaryMatch = path.match(/^\/api\/properties\/([^/]+)\/media\/([^/]+)\/primary$/);

  // GET /api/properties/:id/media/:mediaId — servir imagen o video desde R2 con Edge Cache (CDN)
  if (mediaItemMatch && method === 'GET') {
    const [, propId, mediaId] = mediaItemMatch;
    const edgeCache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
    const cacheKey = new Request(url.toString(), { method: 'GET' });

    if (edgeCache) {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        const resp = new Response(cached.body, cached);
        Object.entries(corsHeaders).forEach(([k, v]) => resp.headers.set(k, v));
        return resp;
      }
    }

    await requirePermission(repo, auth.user, 'properties:read');
    const prop = await repo.getEntity('properties', propId);
    if (!prop) throw Errors.notFound('Propiedad no encontrada');
    const media = [...(prop.photos || []), ...(prop.videos || [])].find((m) => m.id === mediaId);
    if (!media) throw Errors.notFound('Archivo multimedia no encontrado');

    const obj = await repo.getBinary(media.key);
    if (!obj) throw Errors.notFound('Archivo no encontrado en almacenamiento');

    const response = new Response(obj.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': media.mimeType || obj.httpMetadata?.contentType || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });

    if (edgeCache && ctx.execCtx?.waitUntil) {
      ctx.execCtx.waitUntil(edgeCache.put(cacheKey, response.clone()));
    }
    return response;
  }

  // GET /api/properties — listado con búsqueda, filtros combinables, orden y paginación
  if (path === '/api/properties' && method === 'GET') {
    await requirePermission(repo, auth.user, 'properties:read');
    let items = await repo.listEntity('properties');

    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const type = url.searchParams.get('type') || '';
    const operationType = url.searchParams.get('operationType') || '';
    const status = url.searchParams.get('status') || '';
    const city = (url.searchParams.get('city') || '').trim().toLowerCase();
    const ownerId = url.searchParams.get('ownerId') || '';
    const sort = url.searchParams.get('sort') || 'newest';
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 12)));

    if (q) {
      items = items.filter(
        (p) =>
          (p.code || '').toLowerCase().includes(q) ||
          (p.title || '').toLowerCase().includes(q) ||
          (p.address || '').toLowerCase().includes(q) ||
          (p.city || '').toLowerCase().includes(q)
      );
    }
    if (type) items = items.filter((p) => p.type === type);
    if (operationType) {
      items = items.filter((p) => p.operationType === operationType || p.operationType === 'ambas');
    }
    if (status) items = items.filter((p) => p.status === status);
    if (city) items = items.filter((p) => (p.city || '').toLowerCase().includes(city));
    if (ownerId) items = items.filter((p) => p.ownerId === ownerId);

    switch (sort) {
      case 'price_asc':
        items.sort((a, b) => (a.price || 0) - (b.price || 0));
        break;
      case 'price_desc':
        items.sort((a, b) => (b.price || 0) - (a.price || 0));
        break;
      case 'code':
        items.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
        break;
      case 'oldest':
        items.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        break;
      default:
        items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const start = (page - 1) * pageSize;
    const paged = items.slice(start, start + pageSize);

    return jsonResponse(
      { items: paged, pagination: { page, pageSize, total, totalPages } },
      200,
      corsHeaders
    );
  }

  // GET /api/properties/:id — ficha completa con entidades relacionadas
  if (idMatch && method === 'GET') {
    await requirePermission(repo, auth.user, 'properties:read');
    const id = idMatch[1];
    const prop = await repo.getEntity('properties', id);
    if (!prop) throw Errors.notFound('Propiedad no encontrada');

    const [owner, users, interested, visits, operations, documents] = await Promise.all([
      prop.ownerId ? repo.getEntity('clients', prop.ownerId) : Promise.resolve(null),
      repo.listEntity('users'),
      repo.listEntity('interested'),
      repo.listEntity('visits'),
      repo.listEntity('operations'),
      repo.listEntity('documents'),
    ]);

    const agent = users.find((u) => u.id === prop.agentId) || null;
    return jsonResponse(
      {
        item: prop,
        related: {
          owner,
          agent,
          interested: interested.filter((i) => (i.propertyIds || []).includes(id)),
          visits: visits.filter((v) => v.propertyId === id).sort((a, b) => (b.date || '').localeCompare(a.date || '')),
          operations: operations.filter((o) => o.propertyId === id),
          documents: documents.filter((d) => d.propertyId === id),
        },
      },
      200,
      corsHeaders
    );
  }

  // POST /api/properties — crear propiedad
  if (path === '/api/properties' && method === 'POST') {
    await requirePermission(repo, auth.user, 'properties:write');
    const body = await readJsonBody(request);
    const title = requireString(body.title, 'Título', { min: 3, max: 180 });
    const type = requireEnum(body.type, PROPERTY_TYPES, 'Tipo de inmueble');
    const operationType = requireEnum(body.operationType, OPERATION_TYPES, 'Tipo de operación');
    const status = requireEnum(body.status || 'disponible', PROPERTY_STATUSES, 'Estado comercial');
    if (status === 'reservada') {
      throw Errors.conflict('No se puede crear una propiedad directamente como reservada sin una operación asociada.');
    }

    const currency = requireEnum(body.currency || 'USD', ['USD', 'ARS', 'EUR'], 'Moneda');
    const price = optionalNumber(body.price, 'Precio', { min: 0, allowNull: false });
    const ownerId = optionalString(body.ownerId, { max: 60 }) || null;
    if (ownerId) {
      const owner = await repo.getEntity('clients', ownerId);
      if (!owner) throw Errors.unprocessable('El propietario seleccionado no existe', { field: 'ownerId' });
    }

    const code = await repo.nextSequenceCode('properties', 'PROP', 4);
    const features = Array.isArray(body.features)
      ? body.features.map((f) => String(f).trim()).filter(Boolean)
      : optionalString(body.features, { max: 500 })
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const record = await repo.createEntity(
      'properties',
      {
        id: generateId('prop'),
        code,
        title,
        type,
        operationType,
        price,
        currency,
        rentPrice: optionalNumber(body.rentPrice, 'Precio de alquiler'),
        rentCurrency: ['USD', 'ARS', 'EUR'].includes(body.rentCurrency) ? body.rentCurrency : 'ARS',
        address: requireString(body.address, 'Dirección', { min: 2, max: 200 }),
        city: requireString(body.city, 'Localidad', { min: 2, max: 120 }),
        province: optionalString(body.province, { max: 120 }),
        totalArea: optionalNumber(body.totalArea, 'Superficie total'),
        coveredArea: optionalNumber(body.coveredArea, 'Superficie cubierta'),
        rooms: optionalNumber(body.rooms, 'Ambientes', { min: 0, max: 100 }),
        bedrooms: optionalNumber(body.bedrooms, 'Dormitorios', { min: 0, max: 50 }),
        bathrooms: optionalNumber(body.bathrooms, 'Baños', { min: 0, max: 50 }),
        garage: Boolean(body.garage),
        features,
        description: optionalString(body.description, { max: 5000 }),
        photos: [],
        videos: [],
        ownerId,
        agentId: optionalString(body.agentId, { max: 60 }) || auth.user.id,
        status,
        history: [
          {
            date: nowIso(),
            userId: auth.user.id,
            userName: auth.user.fullName,
            action: 'created',
            detail: `Propiedad ${code} creada en estado ${status}`,
          },
        ],
      },
      propertySummary
    );

    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'create',
      entity: 'properties',
      entityId: record.id,
      detail: `Propiedad creada: ${record.code} - ${record.title}`,
    });

    return jsonResponse({ item: record }, 201, corsHeaders);
  }

  // PUT /api/properties/:id — actualizar propiedad
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'properties:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);
    const current = await repo.getEntity('properties', id);
    if (!current) throw Errors.notFound('Propiedad no encontrada');

    const nextStatus = body.status ? requireEnum(body.status, PROPERTY_STATUSES, 'Estado comercial') : current.status;
    await validateStatusChange(repo, current, nextStatus, {
      forceReopen: Boolean(body.forceReopen),
      reason: optionalString(body.statusReason, { max: 300 }),
    });

    if (body.ownerId) {
      const owner = await repo.getEntity('clients', body.ownerId);
      if (!owner) throw Errors.unprocessable('El propietario seleccionado no existe', { field: 'ownerId' });
    }

    const updated = await repo.updateEntity(
      'properties',
      id,
      (cur) => {
        const changes = [];
        const nextPrice = body.price !== undefined ? optionalNumber(body.price, 'Precio', { min: 0, allowNull: false }) : cur.price;
        if (nextPrice !== cur.price) changes.push(`Precio: ${cur.currency} ${cur.price} → ${body.currency || cur.currency} ${nextPrice}`);
        if (nextStatus !== cur.status) changes.push(`Estado: ${cur.status} → ${nextStatus}`);

        const features =
          body.features !== undefined
            ? Array.isArray(body.features)
              ? body.features.map((f) => String(f).trim()).filter(Boolean)
              : optionalString(body.features, { max: 500 })
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
            : cur.features;

        const history = Array.isArray(cur.history) ? cur.history : [];
        history.unshift({
          date: nowIso(),
          userId: auth.user.id,
          userName: auth.user.fullName,
          action: 'updated',
          detail: changes.length ? changes.join(' | ') : 'Datos generales actualizados',
        });

        return {
          ...cur,
          title: body.title !== undefined ? requireString(body.title, 'Título', { min: 3, max: 180 }) : cur.title,
          type: body.type ? requireEnum(body.type, PROPERTY_TYPES, 'Tipo de inmueble') : cur.type,
          operationType: body.operationType ? requireEnum(body.operationType, OPERATION_TYPES, 'Tipo de operación') : cur.operationType,
          price: nextPrice,
          currency: body.currency ? requireEnum(body.currency, ['USD', 'ARS', 'EUR'], 'Moneda') : cur.currency,
          rentPrice: body.rentPrice !== undefined ? optionalNumber(body.rentPrice, 'Precio de alquiler') : cur.rentPrice,
          rentCurrency: body.rentCurrency ? requireEnum(body.rentCurrency, ['USD', 'ARS', 'EUR'], 'Moneda alquiler') : cur.rentCurrency,
          address: body.address !== undefined ? requireString(body.address, 'Dirección', { min: 2, max: 200 }) : cur.address,
          city: body.city !== undefined ? requireString(body.city, 'Localidad', { min: 2, max: 120 }) : cur.city,
          province: body.province !== undefined ? optionalString(body.province, { max: 120 }) : cur.province,
          totalArea: body.totalArea !== undefined ? optionalNumber(body.totalArea, 'Superficie total') : cur.totalArea,
          coveredArea: body.coveredArea !== undefined ? optionalNumber(body.coveredArea, 'Superficie cubierta') : cur.coveredArea,
          rooms: body.rooms !== undefined ? optionalNumber(body.rooms, 'Ambientes', { min: 0, max: 100 }) : cur.rooms,
          bedrooms: body.bedrooms !== undefined ? optionalNumber(body.bedrooms, 'Dormitorios', { min: 0, max: 50 }) : cur.bedrooms,
          bathrooms: body.bathrooms !== undefined ? optionalNumber(body.bathrooms, 'Baños', { min: 0, max: 50 }) : cur.bathrooms,
          garage: body.garage !== undefined ? Boolean(body.garage) : cur.garage,
          features,
          description: body.description !== undefined ? optionalString(body.description, { max: 5000 }) : cur.description,
          ownerId: body.ownerId !== undefined ? optionalString(body.ownerId, { max: 60 }) || null : cur.ownerId,
          agentId: body.agentId !== undefined ? optionalString(body.agentId, { max: 60 }) || null : cur.agentId,
          status: nextStatus,
          history: history.slice(0, 150),
        };
      },
      { expectedVersion: body.expectedVersion, summaryBuilder: propertySummary }
    );

    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'update',
      entity: 'properties',
      entityId: id,
      detail: `Propiedad actualizada: ${updated.code}`,
    });

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // POST /api/properties/:id/history — registrar nota manual en el historial de la propiedad
  if (historyMatch && method === 'POST') {
    await requirePermission(repo, auth.user, 'properties:write');
    const id = historyMatch[1];
    const body = await readJsonBody(request);
    const detail = requireString(body.detail, 'Detalle de la nota', { min: 2, max: 1000 });

    const updated = await repo.updateEntity(
      'properties',
      id,
      (cur) => {
        const history = Array.isArray(cur.history) ? cur.history : [];
        history.unshift({
          date: nowIso(),
          userId: auth.user.id,
          userName: auth.user.fullName,
          action: 'note',
          detail,
        });
        return { ...cur, history: history.slice(0, 150) };
      },
      { expectedVersion: body.expectedVersion, summaryBuilder: propertySummary }
    );

    return jsonResponse({ item: updated }, 201, corsHeaders);
  }

  // PATCH /api/properties/:id/status — cambio rápido de estado comercial
  if (statusMatch && method === 'PATCH') {
    await requirePermission(repo, auth.user, 'properties:write');
    const id = statusMatch[1];
    const body = await readJsonBody(request);
    const nextStatus = requireEnum(body.status, PROPERTY_STATUSES, 'Estado comercial');
    const reason = optionalString(body.reason, { max: 300 });
    const current = await repo.getEntity('properties', id);
    if (!current) throw Errors.notFound('Propiedad no encontrada');

    await validateStatusChange(repo, current, nextStatus, {
      forceReopen: Boolean(body.forceReopen),
      reason,
    });

    const updated = await repo.updateEntity(
      'properties',
      id,
      (cur) => {
        const history = Array.isArray(cur.history) ? cur.history : [];
        history.unshift({
          date: nowIso(),
          userId: auth.user.id,
          userName: auth.user.fullName,
          action: 'status_change',
          detail: `Estado: ${cur.status} → ${nextStatus}${reason ? ` (${reason})` : ''}`,
        });
        return { ...cur, status: nextStatus, history: history.slice(0, 150) };
      },
      { expectedVersion: body.expectedVersion, summaryBuilder: propertySummary }
    );

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // POST /api/properties/:id/media — subida múltiple de fotografías y videos a R2
  if (mediaUploadMatch && method === 'POST') {
    await requirePermission(repo, auth.user, 'properties:write');
    const id = mediaUploadMatch[1];
    const prop = await repo.getEntity('properties', id);
    if (!prop) throw Errors.notFound('Propiedad no encontrada');

    const formData = await request.formData();
    const files = formData.getAll('files');
    if (!files || files.length === 0) {
      throw Errors.badRequest('No se recibieron archivos para subir');
    }

    const uploadedPhotos = [];
    const uploadedVideos = [];

    for (const file of files) {
      if (!(file instanceof File) && typeof file?.arrayBuffer !== 'function') continue;
      const mime = file.type || '';
      const isImage = ALLOWED_IMAGE_MIMES.has(mime);
      const isVideo = ALLOWED_VIDEO_MIMES.has(mime);

      if (!isImage && !isVideo) {
        throw Errors.unprocessable(
          `Formato no permitido (${file.name}: ${mime || 'desconocido'}). Imágenes: JPG, PNG, WebP, AVIF. Videos: MP4, WebM, MOV.`
        );
      }
      if (isImage && file.size > MAX_IMAGE_BYTES) {
        throw Errors.payloadTooLarge(`La imagen "${file.name}" supera el límite de 10 MB`);
      }
      if (isVideo && file.size > MAX_VIDEO_BYTES) {
        throw Errors.payloadTooLarge(`El video "${file.name}" supera el límite de 50 MB`);
      }

      const mediaId = generateId('med');
      const ext = getExtFromMime(mime, file.name);
      const key = `media/properties/${id}/${mediaId}.${ext}`;
      const buffer = await file.arrayBuffer();
      await repo.putBinary(key, buffer, mime, {
        propertyId: id,
        originalName: sanitizeFilename(file.name),
      });

      const entry = {
        id: mediaId,
        key,
        filename: sanitizeFilename(file.name),
        mimeType: mime,
        size: file.size,
        uploadedAt: nowIso(),
      };

      if (isImage) uploadedPhotos.push(entry);
      else uploadedVideos.push(entry);
    }

    const updated = await repo.updateEntity(
      'properties',
      id,
      (cur) => {
        const photos = Array.isArray(cur.photos) ? [...cur.photos] : [];
        const hasPrimary = photos.some((p) => p.isPrimary);
        uploadedPhotos.forEach((ph, idx) => {
          photos.push({
            ...ph,
            isPrimary: !hasPrimary && idx === 0,
            order: photos.length,
          });
        });
        const videos = [...(cur.videos || []), ...uploadedVideos];
        const history = Array.isArray(cur.history) ? cur.history : [];
        history.unshift({
          date: nowIso(),
          userId: auth.user.id,
          userName: auth.user.fullName,
          action: 'media_upload',
          detail: `Se subieron ${uploadedPhotos.length} foto(s) y ${uploadedVideos.length} video(s)`,
        });
        return { ...cur, photos, videos, history: history.slice(0, 150) };
      },
      { summaryBuilder: propertySummary }
    );

    return jsonResponse({ item: updated }, 201, corsHeaders);
  }

  // PATCH /api/properties/:id/media/:mediaId/primary — elegir fotografía principal
  if (mediaPrimaryMatch && method === 'PATCH') {
    await requirePermission(repo, auth.user, 'properties:write');
    const [, propId, mediaId] = mediaPrimaryMatch;
    const updated = await repo.updateEntity(
      'properties',
      propId,
      (cur) => {
        const photos = (cur.photos || []).map((p) => ({ ...p, isPrimary: p.id === mediaId }));
        if (!photos.some((p) => p.isPrimary)) {
          throw Errors.notFound('Fotografía no encontrada');
        }
        return { ...cur, photos };
      },
      { summaryBuilder: propertySummary }
    );
    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // PUT /api/properties/:id/media/reorder — reordenar fotografías
  if (mediaReorderMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'properties:write');
    const propId = mediaReorderMatch[1];
    const body = await readJsonBody(request);
    if (!Array.isArray(body.order)) {
      throw Errors.unprocessable('Se requiere un arreglo "order" con los IDs de las fotos');
    }

    const updated = await repo.updateEntity(
      'properties',
      propId,
      (cur) => {
        const map = new Map((cur.photos || []).map((p) => [p.id, p]));
        const reordered = [];
        for (const mid of body.order) {
          if (map.has(mid)) {
            reordered.push({ ...map.get(mid), order: reordered.length });
            map.delete(mid);
          }
        }
        for (const rest of map.values()) {
          reordered.push({ ...rest, order: reordered.length });
        }
        return { ...cur, photos: reordered };
      },
      { summaryBuilder: propertySummary }
    );
    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // DELETE /api/properties/:id/media/:mediaId — eliminar foto o video
  if (mediaItemMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'properties:write');
    const [, propId, mediaId] = mediaItemMatch;
    let keyToDelete = null;

    const updated = await repo.updateEntity(
      'properties',
      propId,
      (cur) => {
        const photos = [...(cur.photos || [])];
        const videos = [...(cur.videos || [])];
        const pIdx = photos.findIndex((p) => p.id === mediaId);
        const vIdx = videos.findIndex((v) => v.id === mediaId);
        if (pIdx < 0 && vIdx < 0) throw Errors.notFound('Archivo multimedia no encontrado');

        if (pIdx >= 0) {
          const [removed] = photos.splice(pIdx, 1);
          keyToDelete = removed.key;
          if (removed.isPrimary && photos.length > 0) {
            photos[0].isPrimary = true;
          }
          photos.forEach((p, idx) => (p.order = idx));
        } else {
          const [removed] = videos.splice(vIdx, 1);
          keyToDelete = removed.key;
        }
        return { ...cur, photos, videos };
      },
      { summaryBuilder: propertySummary }
    );

    if (keyToDelete) await repo.deleteKey(keyToDelete);
    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // DELETE /api/properties/:id — integridad referencial
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'properties:delete');
    const id = idMatch[1];
    const prop = await repo.getEntity('properties', id);
    if (!prop) throw Errors.notFound('Propiedad no encontrada');

    const operations = await repo.listEntity('operations');
    const linkedOps = operations.filter((o) => o.propertyId === id);
    if (linkedOps.length > 0) {
      throw Errors.conflict(
        `No se puede eliminar la propiedad porque posee ${linkedOps.length} operación(es) registrada(s). Para preservar el historial comercial, cambiá su estado a "Retirada".`
      );
    }

    // Limpiar archivos multimedia en R2
    for (const m of [...(prop.photos || []), ...(prop.videos || [])]) {
      await repo.deleteKey(m.key);
    }

    // Limpiar referencias en interesados
    const interestedList = await repo.listEntity('interested');
    for (const i of interestedList) {
      if ((i.propertyIds || []).includes(id)) {
        await repo.updateEntity(
          'interested',
          i.id,
          (cur) => ({ ...cur, propertyIds: (cur.propertyIds || []).filter((pid) => pid !== id) }),
          {
            summaryBuilder: (x) => ({
              ...i,
              propertyIds: x.propertyIds,
            }),
          }
        );
      }
    }

    await repo.deleteEntity('properties', id);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'delete',
      entity: 'properties',
      entityId: id,
      detail: `Propiedad eliminada: ${prop.code} - ${prop.title}`,
    });

    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de propiedades no encontrada');
}

