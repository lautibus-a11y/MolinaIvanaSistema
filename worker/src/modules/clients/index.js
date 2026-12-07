import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import { optionalString, readJsonBody, requirePhone, requireString, validateEmail } from '../../utils/validation.js';
import { generateId, nowIso } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';
import { logAudit } from '../../services/audit.js';

export const CLIENT_ROLES = ['propietario', 'comprador', 'inquilino', 'vendedor', 'garante', 'otro'];

const clientSummary = (c) => ({
  id: c.id,
  fullName: c.fullName,
  dni: c.dni,
  phone: c.phone,
  whatsapp: c.whatsapp,
  email: c.email,
  roles: c.roles,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

function validateRoles(roles) {
  if (!Array.isArray(roles) || roles.length === 0) {
    throw Errors.unprocessable('Seleccioná al menos un rol para el cliente', { field: 'roles' });
  }
  const unique = [...new Set(roles.filter((r) => CLIENT_ROLES.includes(r)))];
  if (unique.length === 0) {
    throw Errors.unprocessable('Roles de cliente inválidos', { field: 'roles' });
  }
  return unique;
}

export async function handleClients(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/clients\/([^/]+)$/);

  // GET /api/clients
  if (path === '/api/clients' && method === 'GET') {
    await requirePermission(repo, auth.user, 'clients:read');
    let items = await repo.listEntity('clients');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const role = url.searchParams.get('role') || '';

    if (q) {
      items = items.filter(
        (c) =>
          (c.fullName || '').toLowerCase().includes(q) ||
          (c.dni || '').toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q)
      );
    }
    if (role && CLIENT_ROLES.includes(role)) {
      items = items.filter((c) => Array.isArray(c.roles) && c.roles.includes(role));
    }

    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return jsonResponse({ items }, 200, corsHeaders);
  }

  // GET /api/clients/:id — incluye propiedades, operaciones, visitas y documentos relacionados
  if (idMatch && method === 'GET') {
    await requirePermission(repo, auth.user, 'clients:read');
    const id = idMatch[1];
    const client = await repo.getEntity('clients', id);
    if (!client) throw Errors.notFound('Cliente no encontrado');

    const [properties, operations, visits, documents] = await Promise.all([
      repo.listEntity('properties'),
      repo.listEntity('operations'),
      repo.listEntity('visits'),
      repo.listEntity('documents'),
    ]);

    return jsonResponse(
      {
        item: client,
        related: {
          properties: properties.filter((p) => p.ownerId === id),
          operations: operations.filter((o) => o.clientId === id || o.ownerId === id),
          visits: visits.filter((v) => v.clientId === id),
          documents: documents.filter((d) => d.clientId === id),
        },
      },
      200,
      corsHeaders
    );
  }

  // POST /api/clients
  if (path === '/api/clients' && method === 'POST') {
    await requirePermission(repo, auth.user, 'clients:write');
    const body = await readJsonBody(request);
    const fullName = requireString(body.fullName, 'Nombre y apellido', { min: 3, max: 140 });
    const dni = requireString(body.dni, 'DNI / Identificación', { min: 6, max: 40 });
    const phone = requirePhone(body.phone, 'Teléfono');
    const whatsapp = requirePhone(body.whatsapp, 'WhatsApp');
    const email = validateEmail(body.email, { required: true });
    const address = requireString(body.address, 'Dirección', { min: 4, max: 200 });
    const roles = validateRoles(body.roles);

    const existing = await repo.listEntity('clients');
    if (existing.some((c) => c.dni && c.dni.toLowerCase() === dni.toLowerCase())) {
      throw Errors.conflict('Ya existe un cliente registrado con ese DNI/Identificación. Editá el registro existente para agregarle roles.');
    }

    const client = await repo.createEntity(
      'clients',
      {
        id: generateId('cli'),
        fullName,
        dni,
        phone,
        whatsapp,
        email,
        address,
        roles,
        notes: optionalString(body.notes, { max: 2000 }),
        history: [
          {
            date: nowIso(),
            userId: auth.user.id,
            userName: auth.user.fullName,
            action: 'created',
            detail: `Cliente registrado con roles: ${roles.join(', ')}`,
          },
        ],
      },
      clientSummary
    );

    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'create',
      entity: 'clients',
      entityId: client.id,
      detail: `Cliente creado: ${client.fullName}`,
    });

    return jsonResponse({ item: client }, 201, corsHeaders);
  }

  // PUT /api/clients/:id
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'clients:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);
    const dni = body.dni !== undefined ? requireString(body.dni, 'DNI / Identificación', { min: 6, max: 40 }) : undefined;

    if (dni) {
      const existing = await repo.listEntity('clients');
      if (existing.some((c) => c.id !== id && c.dni && c.dni.toLowerCase() === dni.toLowerCase())) {
        throw Errors.conflict('Ya existe otro cliente con ese DNI/Identificación');
      }
    }

    const updated = await repo.updateEntity(
      'clients',
      id,
      (cur) => {
        const nextRoles = body.roles !== undefined ? validateRoles(body.roles) : cur.roles;
        const history = Array.isArray(cur.history) ? cur.history : [];
        history.unshift({
          date: nowIso(),
          userId: auth.user.id,
          userName: auth.user.fullName,
          action: 'updated',
          detail: 'Datos del cliente actualizados',
        });
        return {
          ...cur,
          fullName: body.fullName !== undefined ? requireString(body.fullName, 'Nombre y apellido', { min: 3, max: 140 }) : cur.fullName,
          dni: dni !== undefined ? dni : cur.dni,
          phone: body.phone !== undefined ? requirePhone(body.phone, 'Teléfono') : cur.phone,
          whatsapp: body.whatsapp !== undefined ? requirePhone(body.whatsapp, 'WhatsApp') : cur.whatsapp,
          email: body.email !== undefined ? validateEmail(body.email, { required: true }) : cur.email,
          address: body.address !== undefined ? requireString(body.address, 'Dirección', { min: 4, max: 200 }) : cur.address,
          roles: nextRoles,
          notes: body.notes !== undefined ? optionalString(body.notes, { max: 2000 }) : cur.notes,
          history: history.slice(0, 100),
        };
      },
      { expectedVersion: body.expectedVersion, summaryBuilder: clientSummary }
    );

    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'update',
      entity: 'clients',
      entityId: id,
      detail: `Cliente actualizado: ${updated.fullName}`,
    });

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // DELETE /api/clients/:id — integridad referencial
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'clients:delete');
    const id = idMatch[1];

    const [properties, operations] = await Promise.all([
      repo.listEntity('properties'),
      repo.listEntity('operations'),
    ]);

    const ownedProps = properties.filter((p) => p.ownerId === id);
    if (ownedProps.length > 0) {
      throw Errors.conflict(
        `No se puede eliminar el cliente porque es propietario de ${ownedProps.length} propiedad(es). Reasigná el propietario primero.`
      );
    }

    const linkedOps = operations.filter((o) => o.clientId === id || o.ownerId === id);
    if (linkedOps.length > 0) {
      throw Errors.conflict(
        `No se puede eliminar el cliente porque participa en ${linkedOps.length} operación(es) registrada(s).`
      );
    }

    const deleted = await repo.deleteEntity('clients', id);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'delete',
      entity: 'clients',
      entityId: id,
      detail: `Cliente eliminado: ${deleted.fullName}`,
    });

    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de clientes no encontrada');
}

