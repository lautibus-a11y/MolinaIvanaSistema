import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import { optionalString, readJsonBody, requireString, validateEmail } from '../../utils/validation.js';
import { generateId } from '../../utils/id.js';
import { hashPassword } from '../../services/crypto.js';
import { logAudit } from '../../services/audit.js';
import { sanitizeUser } from '../../middleware/auth.js';
import { getRolesConfig, requirePermission } from '../../middleware/permissions.js';

const userSummary = (u) => ({
  id: u.id,
  fullName: u.fullName,
  email: u.email,
  phone: u.phone || '',
  role: u.role,
  active: u.active !== false,
  createdAt: u.createdAt,
});

export async function handleUsers(ctx) {
  const { request, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/users\/([^/]+)$/);

  // GET /api/users
  if (path === '/api/users' && method === 'GET') {
    // Cualquier usuario autenticado puede ver la lista resumida para asignar responsables
    const items = await repo.listEntity('users');
    return jsonResponse({ items }, 200, corsHeaders);
  }

  // POST /api/users
  if (path === '/api/users' && method === 'POST') {
    await requirePermission(repo, auth.user, 'users:write');
    const body = await readJsonBody(request);
    const fullName = requireString(body.fullName, 'Nombre completo', { min: 2, max: 120 });
    const email = validateEmail(requireString(body.email, 'Correo electrónico'));
    const password = requireString(body.password, 'Contraseña', { min: 8, max: 128 });
    const roles = await getRolesConfig(repo);
    const role = requireString(body.role, 'Rol');
    if (!roles[role]) {
      throw Errors.unprocessable(`Rol inválido: ${role}`);
    }

    const existing = await repo.listEntity('users');
    if (existing.some((u) => u.email.toLowerCase() === email)) {
      throw Errors.conflict('Ya existe un usuario registrado con ese correo electrónico');
    }

    const passwordHash = await hashPassword(password);
    const user = await repo.createEntity(
      'users',
      {
        id: generateId('usr'),
        fullName,
        email,
        phone: optionalString(body.phone, { max: 50 }),
        role,
        active: body.active !== false,
        passwordHash,
      },
      userSummary
    );

    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'create',
      entity: 'users',
      entityId: user.id,
      detail: `Usuario creado: ${user.email} (${user.role})`,
    });

    return jsonResponse({ item: sanitizeUser(user) }, 201, corsHeaders);
  }

  // PUT /api/users/:id
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'users:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);
    const roles = await getRolesConfig(repo);

    if (body.role && !roles[body.role]) {
      throw Errors.unprocessable(`Rol inválido: ${body.role}`);
    }

    const allUsers = await repo.listEntity('users');
    const target = allUsers.find((u) => u.id === id);
    if (!target) throw Errors.notFound('Usuario no encontrado');

    // Evitar desactivar o quitar rol al último admin activo
    const activeAdmins = allUsers.filter((u) => u.role === 'admin' && u.active !== false);
    if (
      target.role === 'admin' &&
      activeAdmins.length <= 1 &&
      ((body.role && body.role !== 'admin') || body.active === false)
    ) {
      throw Errors.conflict('No se puede desactivar ni cambiar el rol del último administrador activo');
    }

    let nextEmail = target.email;
    if (body.email !== undefined) {
      nextEmail = validateEmail(requireString(body.email, 'Correo electrónico'));
      if (allUsers.some((u) => u.id !== id && u.email.toLowerCase() === nextEmail)) {
        throw Errors.conflict('Ya existe otro usuario con ese correo electrónico');
      }
    }

    let newPasswordHash = null;
    if (body.password) {
      const pwd = requireString(body.password, 'Contraseña', { min: 8, max: 128 });
      newPasswordHash = await hashPassword(pwd);
    }

    const updated = await repo.updateEntity(
      'users',
      id,
      (cur) => ({
        ...cur,
        fullName: body.fullName !== undefined ? requireString(body.fullName, 'Nombre completo', { min: 2, max: 120 }) : cur.fullName,
        email: nextEmail,
        phone: body.phone !== undefined ? optionalString(body.phone, { max: 50 }) : cur.phone,
        role: body.role || cur.role,
        active: body.active !== undefined ? Boolean(body.active) : cur.active,
        passwordHash: newPasswordHash || cur.passwordHash,
      }),
      { expectedVersion: body.expectedVersion, summaryBuilder: userSummary }
    );

    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'update',
      entity: 'users',
      entityId: id,
      detail: `Usuario actualizado: ${updated.email}`,
    });

    return jsonResponse({ item: sanitizeUser(updated) }, 200, corsHeaders);
  }

  // DELETE /api/users/:id
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'users:delete');
    const id = idMatch[1];
    if (id === auth.user.id) {
      throw Errors.conflict('No podés eliminar tu propio usuario mientras tenés la sesión activa');
    }
    const allUsers = await repo.listEntity('users');
    const target = allUsers.find((u) => u.id === id);
    if (!target) throw Errors.notFound('Usuario no encontrado');
    const activeAdmins = allUsers.filter((u) => u.role === 'admin' && u.active !== false);
    if (target.role === 'admin' && activeAdmins.length <= 1) {
      throw Errors.conflict('No se puede eliminar al último administrador activo');
    }

    await repo.deleteEntity('users', id);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'delete',
      entity: 'users',
      entityId: id,
      detail: `Usuario eliminado: ${target.email}`,
    });
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de usuarios no encontrada');
}

