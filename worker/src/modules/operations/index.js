import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import {
  optionalNumber,
  optionalString,
  readJsonBody,
  requireEnum,
} from '../../utils/validation.js';
import { generateId, nowIso } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';
import { logAudit } from '../../services/audit.js';
import { propertySummary } from '../properties/index.js';

export const OPERATION_STATUSES = [
  'nuevo_contacto',
  'contactado',
  'visita_realizada',
  'oferta_presentada',
  'en_negociacion',
  'reservada',
  'concretada',
  'cancelada',
];

const operationSummary = (o) => ({
  id: o.id,
  code: o.code,
  propertyId: o.propertyId,
  clientId: o.clientId,
  ownerId: o.ownerId,
  agentId: o.agentId,
  operationType: o.operationType,
  status: o.status,
  agreedPrice: o.agreedPrice,
  currency: o.currency,
  commissionPercent: o.commissionPercent,
  commissionAmount: o.commissionAmount,
  startDate: o.startDate,
  expectedCloseDate: o.expectedCloseDate,
  closeDate: o.closeDate,
  version: o.version,
  createdAt: o.createdAt,
  updatedAt: o.updatedAt,
});

async function syncPropertyForOperation(repo, op, authUser) {
  if (!op.propertyId) return;
  const prop = await repo.getEntity('properties', op.propertyId);
  if (!prop) return;

  let targetStatus = null;
  let detail = '';

  if (op.status === 'reservada' && prop.status === 'disponible') {
    targetStatus = 'reservada';
    detail = `Propiedad reservada automáticamente por operación ${op.code}`;
  } else if (op.status === 'concretada') {
    targetStatus = op.operationType === 'alquiler' ? 'alquilada' : 'vendida';
    detail = `Propiedad marcada como ${targetStatus} al concretar operación ${op.code}`;
  }

  // Nota: una operación cancelada NO modifica automáticamente el estado de la propiedad sin validación explícita.
  if (targetStatus && prop.status !== targetStatus) {
    await repo.updateEntity(
      'properties',
      prop.id,
      (cur) => {
        const history = Array.isArray(cur.history) ? cur.history : [];
        history.unshift({
          date: nowIso(),
          userId: authUser.id,
          userName: authUser.fullName,
          action: 'operation_sync',
          detail,
        });
        return { ...cur, status: targetStatus, history: history.slice(0, 150) };
      },
      { summaryBuilder: propertySummary }
    );
  }
}

export async function handleOperations(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/operations\/([^/]+)$/);
  const statusMatch = path.match(/^\/api\/operations\/([^/]+)\/status$/);

  // GET /api/operations
  if (path === '/api/operations' && method === 'GET') {
    await requirePermission(repo, auth.user, 'operations:read');
    let items = await repo.listEntity('operations');
    const status = url.searchParams.get('status') || '';
    const opType = url.searchParams.get('operationType') || '';
    const propertyId = url.searchParams.get('propertyId') || '';

    if (status) items = items.filter((o) => o.status === status);
    if (opType) items = items.filter((o) => o.operationType === opType);
    if (propertyId) items = items.filter((o) => o.propertyId === propertyId);

    items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return jsonResponse({ items }, 200, corsHeaders);
  }

  // GET /api/operations/:id
  if (idMatch && method === 'GET') {
    await requirePermission(repo, auth.user, 'operations:read');
    const item = await repo.getEntity('operations', idMatch[1]);
    if (!item) throw Errors.notFound('Operación no encontrada');
    const [property, client, owner, documents] = await Promise.all([
      item.propertyId ? repo.getEntity('properties', item.propertyId) : Promise.resolve(null),
      item.clientId ? repo.getEntity('clients', item.clientId) : Promise.resolve(null),
      item.ownerId ? repo.getEntity('clients', item.ownerId) : Promise.resolve(null),
      repo.listEntity('documents'),
    ]);
    return jsonResponse(
      {
        item,
        related: {
          property,
          client,
          owner,
          documents: documents.filter((d) => d.operationId === item.id),
        },
      },
      200,
      corsHeaders
    );
  }

  // POST /api/operations
  if (path === '/api/operations' && method === 'POST') {
    await requirePermission(repo, auth.user, 'operations:write');
    const body = await readJsonBody(request);
    const propertyId = optionalString(body.propertyId, { max: 60 });
    const clientId = optionalString(body.clientId, { max: 60 });
    const operationType = requireEnum(body.operationType || 'venta', ['venta', 'alquiler'], 'Tipo de operación');
    const status = requireEnum(body.status || 'nuevo_contacto', OPERATION_STATUSES, 'Estado');

    if (!propertyId) throw Errors.unprocessable('Debés seleccionar una propiedad', { field: 'propertyId' });
    if (!clientId) throw Errors.unprocessable('Debés seleccionar un cliente interesado', { field: 'clientId' });

    const [prop, client] = await Promise.all([
      repo.getEntity('properties', propertyId),
      repo.getEntity('clients', clientId),
    ]);
    if (!prop) throw Errors.unprocessable('La propiedad seleccionada no existe', { field: 'propertyId' });
    if (!client) throw Errors.unprocessable('El cliente seleccionado no existe', { field: 'clientId' });

    // Reglas de negocio
    if (prop.status === 'vendida') {
      throw Errors.conflict('No se puede crear una operación sobre una propiedad que ya figura como vendida.');
    }
    if (prop.status === 'alquilada' && operationType === 'alquiler') {
      throw Errors.conflict('No se puede crear una operación de alquiler sobre una propiedad que ya figura como alquilada.');
    }

    const agreedPrice = optionalNumber(body.agreedPrice ?? prop.price, 'Precio acordado', { min: 0, allowNull: false });
    const commissionPercent = optionalNumber(body.commissionPercent ?? 3, 'Comisión (%)', { min: 0, max: 50, allowNull: false });
    const commissionAmount =
      body.commissionAmount !== undefined && body.commissionAmount !== ''
        ? optionalNumber(body.commissionAmount, 'Monto comisión', { min: 0, allowNull: false })
        : Math.round((agreedPrice * commissionPercent) / 100);

    const code = await repo.nextSequenceCode('operations', 'OP', 4);
    const now = nowIso();
    const record = await repo.createEntity(
      'operations',
      {
        id: generateId('op'),
        code,
        propertyId,
        clientId,
        ownerId: body.ownerId || prop.ownerId || null,
        agentId: optionalString(body.agentId, { max: 60 }) || auth.user.id,
        operationType,
        status,
        agreedPrice,
        currency: requireEnum(body.currency || prop.currency || 'USD', ['USD', 'ARS', 'EUR'], 'Moneda'),
        commissionPercent,
        commissionAmount,
        startDate: optionalString(body.startDate, { max: 30 }) || now.slice(0, 10),
        expectedCloseDate: optionalString(body.expectedCloseDate, { max: 30 }) || null,
        closeDate: status === 'concretada' ? optionalString(body.closeDate, { max: 30 }) || now.slice(0, 10) : null,
        notes: optionalString(body.notes, { max: 3000 }),
        statusHistory: [
          {
            from: null,
            to: status,
            date: now,
            userId: auth.user.id,
            userName: auth.user.fullName,
            note: 'Operación creada',
          },
        ],
      },
      operationSummary
    );

    await syncPropertyForOperation(repo, record, auth.user);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'create',
      entity: 'operations',
      entityId: record.id,
      detail: `Operación ${record.code} creada (${record.operationType} - ${record.status})`,
    });

    return jsonResponse({ item: record }, 201, corsHeaders);
  }

  // PUT /api/operations/:id
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'operations:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);
    const now = nowIso();

    const updated = await repo.updateEntity(
      'operations',
      id,
      (cur) => {
        const nextStatus = body.status ? requireEnum(body.status, OPERATION_STATUSES, 'Estado') : cur.status;
        const agreedPrice = body.agreedPrice !== undefined ? optionalNumber(body.agreedPrice, 'Precio acordado', { min: 0, allowNull: false }) : cur.agreedPrice;
        const commissionPercent = body.commissionPercent !== undefined ? optionalNumber(body.commissionPercent, 'Comisión (%)', { min: 0, max: 50, allowNull: false }) : cur.commissionPercent;
        const commissionAmount =
          body.commissionAmount !== undefined && body.commissionAmount !== ''
            ? optionalNumber(body.commissionAmount, 'Monto comisión', { min: 0, allowNull: false })
            : Math.round((agreedPrice * commissionPercent) / 100);

        const statusHistory = Array.isArray(cur.statusHistory) ? [...cur.statusHistory] : [];
        if (nextStatus !== cur.status) {
          statusHistory.unshift({
            from: cur.status,
            to: nextStatus,
            date: now,
            userId: auth.user.id,
            userName: auth.user.fullName,
            note: optionalString(body.statusNote, { max: 500 }) || `Cambio de estado a ${nextStatus}`,
          });
        }

        return {
          ...cur,
          agentId: body.agentId !== undefined ? optionalString(body.agentId, { max: 60 }) : cur.agentId,
          operationType: body.operationType ? requireEnum(body.operationType, ['venta', 'alquiler'], 'Tipo') : cur.operationType,
          status: nextStatus,
          agreedPrice,
          currency: body.currency ? requireEnum(body.currency, ['USD', 'ARS', 'EUR'], 'Moneda') : cur.currency,
          commissionPercent,
          commissionAmount,
          expectedCloseDate: body.expectedCloseDate !== undefined ? optionalString(body.expectedCloseDate, { max: 30 }) || null : cur.expectedCloseDate,
          closeDate:
            nextStatus === 'concretada' && !cur.closeDate
              ? now.slice(0, 10)
              : body.closeDate !== undefined
              ? optionalString(body.closeDate, { max: 30 }) || null
              : cur.closeDate,
          notes: body.notes !== undefined ? optionalString(body.notes, { max: 3000 }) : cur.notes,
          statusHistory: statusHistory.slice(0, 100),
        };
      },
      { expectedVersion: body.expectedVersion, summaryBuilder: operationSummary }
    );

    await syncPropertyForOperation(repo, updated, auth.user);
    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // PATCH /api/operations/:id/status — transición de etapa con historial
  if (statusMatch && method === 'PATCH') {
    await requirePermission(repo, auth.user, 'operations:write');
    const id = statusMatch[1];
    const body = await readJsonBody(request);
    const nextStatus = requireEnum(body.status, OPERATION_STATUSES, 'Estado');
    const note = optionalString(body.note, { max: 500 });
    const now = nowIso();

    const updated = await repo.updateEntity(
      'operations',
      id,
      (cur) => {
        const statusHistory = Array.isArray(cur.statusHistory) ? [...cur.statusHistory] : [];
        if (nextStatus !== cur.status) {
          statusHistory.unshift({
            from: cur.status,
            to: nextStatus,
            date: now,
            userId: auth.user.id,
            userName: auth.user.fullName,
            note: note || `Cambio a ${nextStatus}`,
          });
        }
        return {
          ...cur,
          status: nextStatus,
          closeDate: nextStatus === 'concretada' && !cur.closeDate ? now.slice(0, 10) : cur.closeDate,
          statusHistory: statusHistory.slice(0, 100),
        };
      },
      { expectedVersion: body.expectedVersion, summaryBuilder: operationSummary }
    );

    await syncPropertyForOperation(repo, updated, auth.user);

    let propertyWarning = null;
    if (nextStatus === 'cancelada' && updated.propertyId) {
      const prop = await repo.getEntity('properties', updated.propertyId);
      if (prop && prop.status === 'reservada') {
        const ops = await repo.listEntity('operations');
        const otherActive = ops.filter(
          (o) => o.id !== updated.id && o.propertyId === prop.id && !['cancelada', 'concretada'].includes(o.status)
        );
        propertyWarning =
          otherActive.length === 0
            ? 'La propiedad continúa en estado "Reservada". Verificá su situación comercial si deseás volverla a "Disponible".'
            : 'La propiedad posee otras operaciones activas; su estado comercial no fue modificado.';
      }
    }

    return jsonResponse({ item: updated, propertyWarning }, 200, corsHeaders);
  }

  // DELETE /api/operations/:id
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'operations:delete');
    const id = idMatch[1];
    const op = await repo.getEntity('operations', id);
    if (!op) throw Errors.notFound('Operación no encontrada');
    if (op.status === 'concretada') {
      throw Errors.conflict('No se puede eliminar una operación concretada para preservar el historial financiero y comercial.');
    }
    await repo.deleteEntity('operations', id);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'delete',
      entity: 'operations',
      entityId: id,
      detail: `Operación eliminada: ${op.code}`,
    });
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de operaciones no encontrada');
}

