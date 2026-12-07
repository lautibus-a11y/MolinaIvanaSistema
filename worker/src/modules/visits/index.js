import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import { optionalString, readJsonBody, requireEnum, requireString } from '../../utils/validation.js';
import { generateId } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';

const VISIT_STATUSES = ['programada', 'realizada', 'cancelada', 'reprogramada'];
const EVENT_TYPES = ['visita', 'reunion', 'firma', 'tasacion', 'otro'];

const visitSummary = (v) => ({
  id: v.id,
  title: v.title,
  eventType: v.eventType,
  propertyId: v.propertyId,
  clientId: v.clientId,
  agentId: v.agentId,
  date: v.date,
  startTime: v.startTime,
  endTime: v.endTime,
  status: v.status,
  notes: v.notes,
  version: v.version,
  createdAt: v.createdAt,
});

export async function handleVisits(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/visits\/([^/]+)$/);

  // GET /api/visits
  if (path === '/api/visits' && method === 'GET') {
    await requirePermission(repo, auth.user, 'visits:read');
    let items = await repo.listEntity('visits');
    const from = url.searchParams.get('from') || '';
    const to = url.searchParams.get('to') || '';
    const status = url.searchParams.get('status') || '';
    const eventType = url.searchParams.get('eventType') || '';
    const agentId = url.searchParams.get('agentId') || '';

    if (from) items = items.filter((v) => (v.date || '') >= from);
    if (to) items = items.filter((v) => (v.date || '') <= to);
    if (status) items = items.filter((v) => v.status === status);
    if (eventType) items = items.filter((v) => v.eventType === eventType);
    if (agentId) items = items.filter((v) => v.agentId === agentId);

    items.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    return jsonResponse({ items }, 200, corsHeaders);
  }

  // POST /api/visits
  if (path === '/api/visits' && method === 'POST') {
    await requirePermission(repo, auth.user, 'visits:write');
    const body = await readJsonBody(request);
    const title = requireString(body.title, 'Título', { min: 2, max: 160 });
    const eventType = requireEnum(body.eventType || 'visita', EVENT_TYPES, 'Tipo de evento');
    const status = requireEnum(body.status || 'programada', VISIT_STATUSES, 'Estado');
    const date = requireString(body.date, 'Fecha', { min: 8, max: 20 });
    const startTime = requireString(body.startTime || '10:00', 'Hora de inicio', { min: 4, max: 10 });
    const endTime = optionalString(body.endTime, { max: 10 }) || startTime;

    const record = await repo.createEntity(
      'visits',
      {
        id: generateId('vis'),
        title,
        eventType,
        propertyId: optionalString(body.propertyId, { max: 60 }) || null,
        clientId: optionalString(body.clientId, { max: 60 }) || null,
        agentId: optionalString(body.agentId, { max: 60 }) || auth.user.id,
        date,
        startTime,
        endTime,
        status,
        notes: optionalString(body.notes, { max: 2000 }),
      },
      visitSummary
    );

    return jsonResponse({ item: record }, 201, corsHeaders);
  }

  // PUT /api/visits/:id
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'visits:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);

    const updated = await repo.updateEntity(
      'visits',
      id,
      (cur) => ({
        ...cur,
        title: body.title !== undefined ? requireString(body.title, 'Título', { min: 2, max: 160 }) : cur.title,
        eventType: body.eventType ? requireEnum(body.eventType, EVENT_TYPES, 'Tipo de evento') : cur.eventType,
        propertyId: body.propertyId !== undefined ? optionalString(body.propertyId, { max: 60 }) || null : cur.propertyId,
        clientId: body.clientId !== undefined ? optionalString(body.clientId, { max: 60 }) || null : cur.clientId,
        agentId: body.agentId !== undefined ? optionalString(body.agentId, { max: 60 }) : cur.agentId,
        date: body.date !== undefined ? requireString(body.date, 'Fecha', { min: 8, max: 20 }) : cur.date,
        startTime: body.startTime !== undefined ? requireString(body.startTime, 'Hora de inicio', { min: 4, max: 10 }) : cur.startTime,
        endTime: body.endTime !== undefined ? optionalString(body.endTime, { max: 10 }) : cur.endTime,
        status: body.status ? requireEnum(body.status, VISIT_STATUSES, 'Estado') : cur.status,
        notes: body.notes !== undefined ? optionalString(body.notes, { max: 2000 }) : cur.notes,
      }),
      { expectedVersion: body.expectedVersion, summaryBuilder: visitSummary }
    );

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // DELETE /api/visits/:id
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'visits:delete');
    await repo.deleteEntity('visits', idMatch[1]);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de visitas no encontrada');
}

