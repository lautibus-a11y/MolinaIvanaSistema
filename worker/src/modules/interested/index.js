import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import {
  optionalNumber,
  optionalString,
  readJsonBody,
  requireEnum,
  requireString,
  validateEmail,
} from '../../utils/validation.js';
import { generateId, nowIso } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';
import { logAudit } from '../../services/audit.js';

const INTERESTED_STATUS = ['activo', 'en_seguimiento', 'pausado', 'convertido', 'descartado'];

const interestedSummary = (i) => ({
  id: i.id,
  clientId: i.clientId || null,
  fullName: i.fullName,
  phone: i.phone,
  email: i.email,
  operationType: i.operationType,
  budgetMin: i.budgetMin,
  budgetMax: i.budgetMax,
  currency: i.currency,
  desiredLocation: i.desiredLocation,
  desiredType: i.desiredType,
  propertyIds: i.propertyIds || [],
  agentId: i.agentId,
  status: i.status,
  nextFollowUp: i.nextFollowUp,
  lastContactAt: i.lastContactAt || null,
  createdAt: i.createdAt,
});

export async function handleInterested(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/interested\/([^/]+)$/);
  const contactMatch = path.match(/^\/api\/interested\/([^/]+)\/contacts$/);

  // GET /api/interested
  if (path === '/api/interested' && method === 'GET') {
    await requirePermission(repo, auth.user, 'interested:read');
    let items = await repo.listEntity('interested');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const status = url.searchParams.get('status') || '';
    const opType = url.searchParams.get('operationType') || '';
    const propertyId = url.searchParams.get('propertyId') || '';

    if (q) {
      items = items.filter(
        (i) =>
          (i.fullName || '').toLowerCase().includes(q) ||
          (i.desiredLocation || '').toLowerCase().includes(q) ||
          (i.phone || '').toLowerCase().includes(q)
      );
    }
    if (status) items = items.filter((i) => i.status === status);
    if (opType) items = items.filter((i) => i.operationType === opType);
    if (propertyId) items = items.filter((i) => (i.propertyIds || []).includes(propertyId));

    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return jsonResponse({ items }, 200, corsHeaders);
  }

  // GET /api/interested/:id
  if (idMatch && method === 'GET') {
    await requirePermission(repo, auth.user, 'interested:read');
    const item = await repo.getEntity('interested', idMatch[1]);
    if (!item) throw Errors.notFound('Interesado no encontrado');
    return jsonResponse({ item }, 200, corsHeaders);
  }

  // POST /api/interested
  if (path === '/api/interested' && method === 'POST') {
    await requirePermission(repo, auth.user, 'interested:write');
    const body = await readJsonBody(request);
    const fullName = requireString(body.fullName, 'Nombre completo', { min: 1, max: 140 });
    const operationType = requireEnum(body.operationType || 'venta', ['venta', 'alquiler', 'ambas'], 'Tipo de operación');
    const status = requireEnum(body.status || 'activo', INTERESTED_STATUS, 'Estado');
    const currency = requireEnum(body.currency || 'USD', ['USD', 'ARS', 'EUR'], 'Moneda');

    const propertyIds = Array.isArray(body.propertyIds) ? [...new Set(body.propertyIds.filter(Boolean))] : [];
    if (propertyIds.length > 0) {
      const props = await repo.listEntity('properties');
      const validIds = new Set(props.map((p) => p.id));
      for (const pid of propertyIds) {
        if (!validIds.has(pid)) throw Errors.unprocessable(`Propiedad asociada inexistente: ${pid}`);
      }
    }

    const record = await repo.createEntity(
      'interested',
      {
        id: generateId('int'),
        clientId: optionalString(body.clientId, { max: 60 }) || null,
        fullName,
        phone: optionalString(body.phone, { max: 80 }),
        whatsapp: optionalString(body.whatsapp, { max: 80 }),
        email: optionalString(body.email, { max: 160 }),
        operationType,
        budgetMin: optionalNumber(body.budgetMin, 'Presupuesto mínimo'),
        budgetMax: optionalNumber(body.budgetMax, 'Presupuesto máximo'),
        currency,
        desiredLocation: optionalString(body.desiredLocation, { max: 200 }),
        desiredType: optionalString(body.desiredType, { max: 60 }),
        desiredFeatures: optionalString(body.desiredFeatures, { max: 1000 }),
        propertyIds,
        agentId: optionalString(body.agentId, { max: 60 }) || auth.user.id,
        status,
        nextFollowUp: optionalString(body.nextFollowUp, { max: 30 }) || null,
        notes: optionalString(body.notes, { max: 2000 }),
        lastContactAt: null,
        contactHistory: [],
      },
      interestedSummary
    );

    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'create',
      entity: 'interested',
      entityId: record.id,
      detail: `Interesado registrado: ${record.fullName}`,
    });

    return jsonResponse({ item: record }, 201, corsHeaders);
  }

  // PUT /api/interested/:id
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'interested:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);

    const updated = await repo.updateEntity(
      'interested',
      id,
      (cur) => ({
        ...cur,
        clientId: body.clientId !== undefined ? optionalString(body.clientId, { max: 60 }) || null : cur.clientId,
        fullName: body.fullName !== undefined ? requireString(body.fullName, 'Nombre completo', { min: 1, max: 140 }) : cur.fullName,
        phone: body.phone !== undefined ? optionalString(body.phone, { max: 80 }) : cur.phone,
        whatsapp: body.whatsapp !== undefined ? optionalString(body.whatsapp, { max: 80 }) : cur.whatsapp,
        email: body.email !== undefined ? optionalString(body.email, { max: 160 }) : cur.email,
        operationType: body.operationType ? requireEnum(body.operationType, ['venta', 'alquiler', 'ambas'], 'Tipo de operación') : cur.operationType,
        budgetMin: body.budgetMin !== undefined ? optionalNumber(body.budgetMin, 'Presupuesto mínimo') : cur.budgetMin,
        budgetMax: body.budgetMax !== undefined ? optionalNumber(body.budgetMax, 'Presupuesto máximo') : cur.budgetMax,
        currency: body.currency ? requireEnum(body.currency, ['USD', 'ARS', 'EUR'], 'Moneda') : cur.currency,
        desiredLocation: body.desiredLocation !== undefined ? optionalString(body.desiredLocation, { max: 200 }) : cur.desiredLocation,
        desiredType: body.desiredType !== undefined ? optionalString(body.desiredType, { max: 60 }) : cur.desiredType,
        desiredFeatures: body.desiredFeatures !== undefined ? optionalString(body.desiredFeatures, { max: 1000 }) : cur.desiredFeatures,
        propertyIds: Array.isArray(body.propertyIds) ? [...new Set(body.propertyIds.filter(Boolean))] : cur.propertyIds,
        agentId: body.agentId !== undefined ? optionalString(body.agentId, { max: 60 }) : cur.agentId,
        status: body.status ? requireEnum(body.status, INTERESTED_STATUS, 'Estado') : cur.status,
        nextFollowUp: body.nextFollowUp !== undefined ? optionalString(body.nextFollowUp, { max: 30 }) || null : cur.nextFollowUp,
        notes: body.notes !== undefined ? optionalString(body.notes, { max: 2000 }) : cur.notes,
      }),
      { expectedVersion: body.expectedVersion, summaryBuilder: interestedSummary }
    );

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // POST /api/interested/:id/contacts — registrar seguimiento/contacto
  if (contactMatch && method === 'POST') {
    await requirePermission(repo, auth.user, 'interested:write');
    const id = contactMatch[1];
    const body = await readJsonBody(request);
    const channel = requireEnum(body.channel || 'telefono', ['telefono', 'whatsapp', 'email', 'presencial', 'otro'], 'Canal');
    const summary = requireString(body.summary, 'Resumen del contacto', { min: 2, max: 1000 });
    const nextFollowUp = body.nextFollowUp !== undefined ? optionalString(body.nextFollowUp, { max: 30 }) || null : undefined;

    const now = nowIso();
    const updated = await repo.updateEntity(
      'interested',
      id,
      (cur) => {
        const history = Array.isArray(cur.contactHistory) ? cur.contactHistory : [];
        history.unshift({
          id: generateId('cnt'),
          date: now,
          userId: auth.user.id,
          userName: auth.user.fullName,
          channel,
          summary,
        });
        return {
          ...cur,
          lastContactAt: now,
          nextFollowUp: nextFollowUp !== undefined ? nextFollowUp : cur.nextFollowUp,
          contactHistory: history.slice(0, 100),
        };
      },
      { summaryBuilder: interestedSummary }
    );

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // DELETE /api/interested/:id
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'interested:delete');
    await repo.deleteEntity('interested', idMatch[1]);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de interesados no encontrada');
}

