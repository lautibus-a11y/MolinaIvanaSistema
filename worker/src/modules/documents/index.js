import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import { optionalString, requireEnum, requireString } from '../../utils/validation.js';
import { generateId, sanitizeFilename } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';

const DOC_CATEGORIES = ['escritura', 'contrato', 'reserva', 'dni', 'plano', 'impuesto', 'tasacion', 'otro'];
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/html',
]);
const MAX_DOC_BYTES = 15 * 1024 * 1024; // 15 MB

const docSummary = (d) => ({
  id: d.id,
  title: d.title,
  category: d.category,
  filename: d.filename,
  mimeType: d.mimeType,
  size: d.size,
  propertyId: d.propertyId,
  clientId: d.clientId,
  operationId: d.operationId,
  expirationDate: d.expirationDate,
  notes: d.notes,
  uploadedBy: d.uploadedBy,
  createdAt: d.createdAt,
});

export async function handleDocuments(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/documents\/([^/]+)$/);
  const downloadMatch = path.match(/^\/api\/documents\/([^/]+)\/download$/);
  const previewMatch = path.match(/^\/api\/documents\/([^/]+)\/preview$/);

  // GET /api/documents
  if (path === '/api/documents' && method === 'GET') {
    await requirePermission(repo, auth.user, 'documents:read');
    let items = await repo.listEntity('documents');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const category = url.searchParams.get('category') || '';
    const propertyId = url.searchParams.get('propertyId') || '';
    const clientId = url.searchParams.get('clientId') || '';
    const operationId = url.searchParams.get('operationId') || '';

    if (q) {
      items = items.filter(
        (d) =>
          (d.title || '').toLowerCase().includes(q) ||
          (d.filename || '').toLowerCase().includes(q)
      );
    }
    if (category) items = items.filter((d) => d.category === category);
    if (propertyId) items = items.filter((d) => d.propertyId === propertyId);
    if (clientId) items = items.filter((d) => d.clientId === clientId);
    if (operationId) items = items.filter((d) => d.operationId === operationId);

    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return jsonResponse({ items }, 200, corsHeaders);
  }

  // GET /api/documents/:id/preview — previsualización inline (PDF, imágenes, HTML, TXT)
  if (previewMatch && method === 'GET') {
    await requirePermission(repo, auth.user, 'documents:read');
    const doc = await repo.getEntity('documents', previewMatch[1]);
    if (!doc) throw Errors.notFound('Documento no encontrado');
    const obj = await repo.getBinary(doc.key);
    if (!obj) throw Errors.notFound('Archivo físico no encontrado en R2');

    const headers = {
      ...corsHeaders,
      'Content-Type': doc.mimeType || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${doc.filename}"`,
      'Cache-Control': 'private, max-age=300',
    };
    // Permitir incrustar en <iframe> desde el frontend (Pages / localhost)
    delete headers['X-Frame-Options'];
    return new Response(obj.body, { status: 200, headers });
  }

  // PUT /api/documents/:id — actualizar contenido/metadatos de documento creado en el editor
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'documents:write');
    const id = idMatch[1];
    const doc = await repo.getEntity('documents', id);
    if (!doc) throw Errors.notFound('Documento no encontrado');

    const formData = await request.formData();
    const file = formData.get('file');
    let nextSize = doc.size;
    if (file && typeof file.arrayBuffer === 'function') {
      if (!ALLOWED_DOC_MIMES.has(file.type)) {
        throw Errors.unprocessable(`Tipo de archivo no permitido (${file.type || 'desconocido'})`);
      }
      if (file.size > MAX_DOC_BYTES) {
        throw Errors.payloadTooLarge('El documento supera el tamaño máximo permitido de 15 MB');
      }
      const buffer = await file.arrayBuffer();
      await repo.putBinary(doc.key, buffer, file.type, { documentId: id });
      nextSize = file.size;
    }

    const updated = await repo.updateEntity(
      'documents',
      id,
      (cur) => ({
        ...cur,
        title: formData.get('title') ? requireString(String(formData.get('title')), 'Título', { min: 2, max: 180 }) : cur.title,
        category: formData.get('category') ? requireEnum(String(formData.get('category')), DOC_CATEGORIES, 'Categoría') : cur.category,
        propertyId: formData.has('propertyId') ? optionalString(formData.get('propertyId'), { max: 60 }) || null : cur.propertyId,
        clientId: formData.has('clientId') ? optionalString(formData.get('clientId'), { max: 60 }) || null : cur.clientId,
        operationId: formData.has('operationId') ? optionalString(formData.get('operationId'), { max: 60 }) || null : cur.operationId,
        expirationDate: formData.has('expirationDate') ? optionalString(formData.get('expirationDate'), { max: 20 }) || null : cur.expirationDate,
        size: nextSize,
      }),
      { summaryBuilder: docSummary }
    );

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // GET /api/documents/:id/download
  if (downloadMatch && method === 'GET') {
    await requirePermission(repo, auth.user, 'documents:read');
    const doc = await repo.getEntity('documents', downloadMatch[1]);
    if (!doc) throw Errors.notFound('Documento no encontrado');
    const obj = await repo.getBinary(doc.key);
    if (!obj) throw Errors.notFound('Archivo físico no encontrado en R2');

    return new Response(obj.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': doc.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${doc.filename}"`,
      },
    });
  }

  // POST /api/documents — multipart/form-data
  if (path === '/api/documents' && method === 'POST') {
    await requirePermission(repo, auth.user, 'documents:write');
    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      throw Errors.unprocessable('Debés seleccionar un archivo para subir', { field: 'file' });
    }
    if (!ALLOWED_DOC_MIMES.has(file.type)) {
      throw Errors.unprocessable(
        `Tipo de archivo no permitido (${file.type || 'desconocido'}). Se permiten PDF, imágenes, Word, Excel y TXT.`
      );
    }
    if (file.size > MAX_DOC_BYTES) {
      throw Errors.payloadTooLarge('El documento supera el tamaño máximo permitido de 15 MB');
    }

    const title = requireString(String(formData.get('title') || file.name), 'Título', { min: 2, max: 180 });
    const category = requireEnum(String(formData.get('category') || 'otro'), DOC_CATEGORIES, 'Categoría');
    const id = generateId('doc');
    const filename = sanitizeFilename(file.name);
    const key = `media/documents/${id}/${filename}`;

    const buffer = await file.arrayBuffer();
    await repo.putBinary(key, buffer, file.type, { documentId: id, title });

    const record = await repo.createEntity(
      'documents',
      {
        id,
        title,
        category,
        filename,
        key,
        mimeType: file.type,
        size: file.size,
        propertyId: optionalString(formData.get('propertyId'), { max: 60 }) || null,
        clientId: optionalString(formData.get('clientId'), { max: 60 }) || null,
        operationId: optionalString(formData.get('operationId'), { max: 60 }) || null,
        expirationDate: optionalString(formData.get('expirationDate'), { max: 20 }) || null,
        notes: optionalString(formData.get('notes'), { max: 1500 }),
        uploadedBy: auth.user.id,
      },
      docSummary
    );

    return jsonResponse({ item: record }, 201, corsHeaders);
  }

  // DELETE /api/documents/:id
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'documents:delete');
    const doc = await repo.getEntity('documents', idMatch[1]);
    if (!doc) throw Errors.notFound('Documento no encontrado');
    if (doc.key) await repo.deleteKey(doc.key);
    await repo.deleteEntity('documents', idMatch[1]);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de documentación no encontrada');
}

