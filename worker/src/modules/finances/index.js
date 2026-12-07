import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import {
  optionalNumber,
  optionalString,
  readJsonBody,
  requireEnum,
  requireString,
} from '../../utils/validation.js';
import { generateId, nowIso } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';

const FINANCE_TYPES = ['ingreso', 'egreso'];
const FINANCE_CATEGORIES = [
  'comision',
  'honorario',
  'alquiler',
  'gasto_operativo',
  'liquidacion',
  'impuesto',
  'otro',
];

const financeSummary = (f) => ({
  id: f.id,
  type: f.type,
  category: f.category,
  amount: f.amount,
  currency: f.currency,
  date: f.date,
  description: f.description,
  operationId: f.operationId,
  propertyId: f.propertyId,
  clientId: f.clientId,
  paymentMethod: f.paymentMethod,
  status: f.status,
  version: f.version,
  createdAt: f.createdAt,
});

export async function handleFinances(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/finances\/([^/]+)$/);

  // GET /api/finances
  if (path === '/api/finances' && method === 'GET') {
    await requirePermission(repo, auth.user, 'finances:read');
    let items = await repo.listEntity('finances');
    const type = url.searchParams.get('type') || '';
    const category = url.searchParams.get('category') || '';
    const currency = url.searchParams.get('currency') || '';
    const operationId = url.searchParams.get('operationId') || '';
    const from = url.searchParams.get('from') || '';
    const to = url.searchParams.get('to') || '';

    if (type) items = items.filter((f) => f.type === type);
    if (category) items = items.filter((f) => f.category === category);
    if (currency) items = items.filter((f) => f.currency === currency);
    if (operationId) items = items.filter((f) => f.operationId === operationId);
    if (from) items = items.filter((f) => (f.date || '') >= from);
    if (to) items = items.filter((f) => (f.date || '') <= to);

    items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    // Totales agrupados por moneda
    const totalsByCurrency = {};
    for (const item of items) {
      if (item.status === 'anulado') continue;
      const cur = item.currency || 'USD';
      if (!totalsByCurrency[cur]) {
        totalsByCurrency[cur] = { ingresos: 0, egresos: 0, comisiones: 0, balance: 0 };
      }
      if (item.type === 'ingreso') {
        totalsByCurrency[cur].ingresos += item.amount || 0;
        if (item.category === 'comision') totalsByCurrency[cur].comisiones += item.amount || 0;
      } else {
        totalsByCurrency[cur].egresos += item.amount || 0;
      }
      totalsByCurrency[cur].balance = totalsByCurrency[cur].ingresos - totalsByCurrency[cur].egresos;
    }

    return jsonResponse({ items, totalsByCurrency }, 200, corsHeaders);
  }

  // POST /api/finances
  if (path === '/api/finances' && method === 'POST') {
    await requirePermission(repo, auth.user, 'finances:write');
    const body = await readJsonBody(request);
    const type = requireEnum(body.type, FINANCE_TYPES, 'Tipo de movimiento');
    const category = requireEnum(body.category, FINANCE_CATEGORIES, 'Categoría');
    const amount = optionalNumber(body.amount, 'Monto', { min: 0.01, allowNull: false });
    const currency = requireEnum(body.currency || 'USD', ['USD', 'ARS', 'EUR'], 'Moneda');
    const description = requireString(body.description, 'Descripción', { min: 2, max: 300 });
    const date = optionalString(body.date, { max: 20 }) || nowIso().slice(0, 10);

    const record = await repo.createEntity(
      'finances',
      {
        id: generateId('fin'),
        type,
        category,
        amount,
        currency,
        date,
        description,
        operationId: optionalString(body.operationId, { max: 60 }) || null,
        propertyId: optionalString(body.propertyId, { max: 60 }) || null,
        clientId: optionalString(body.clientId, { max: 60 }) || null,
        paymentMethod: optionalString(body.paymentMethod, { max: 60 }) || 'transferencia',
        status: requireEnum(body.status || 'confirmado', ['pendiente', 'confirmado', 'anulado'], 'Estado'),
        notes: optionalString(body.notes, { max: 1500 }),
        createdBy: auth.user.id,
      },
      financeSummary
    );

    return jsonResponse({ item: record }, 201, corsHeaders);
  }

  // PUT /api/finances/:id
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'finances:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);

    const updated = await repo.updateEntity(
      'finances',
      id,
      (cur) => ({
        ...cur,
        type: body.type ? requireEnum(body.type, FINANCE_TYPES, 'Tipo') : cur.type,
        category: body.category ? requireEnum(body.category, FINANCE_CATEGORIES, 'Categoría') : cur.category,
        amount: body.amount !== undefined ? optionalNumber(body.amount, 'Monto', { min: 0.01, allowNull: false }) : cur.amount,
        currency: body.currency ? requireEnum(body.currency, ['USD', 'ARS', 'EUR'], 'Moneda') : cur.currency,
        date: body.date !== undefined ? optionalString(body.date, { max: 20 }) : cur.date,
        description: body.description !== undefined ? requireString(body.description, 'Descripción', { min: 2, max: 300 }) : cur.description,
        operationId: body.operationId !== undefined ? optionalString(body.operationId, { max: 60 }) || null : cur.operationId,
        propertyId: body.propertyId !== undefined ? optionalString(body.propertyId, { max: 60 }) || null : cur.propertyId,
        clientId: body.clientId !== undefined ? optionalString(body.clientId, { max: 60 }) || null : cur.clientId,
        paymentMethod: body.paymentMethod !== undefined ? optionalString(body.paymentMethod, { max: 60 }) : cur.paymentMethod,
        status: body.status ? requireEnum(body.status, ['pendiente', 'confirmado', 'anulado'], 'Estado') : cur.status,
        notes: body.notes !== undefined ? optionalString(body.notes, { max: 1500 }) : cur.notes,
      }),
      { expectedVersion: body.expectedVersion, summaryBuilder: financeSummary }
    );

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // DELETE /api/finances/:id
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'finances:delete');
    await repo.deleteEntity('finances', idMatch[1]);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de finanzas no encontrada');
}

