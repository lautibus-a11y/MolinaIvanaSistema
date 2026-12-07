import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import { generateId } from '../../utils/id.js';
import { sanitizeUser } from '../../middleware/auth.js';
import { DEFAULT_ROLES, getRolesConfig } from '../../middleware/permissions.js';

/**
 * Garantiza que exista al menos un usuario administrador y la configuración base en R2
 * para operar sin pantalla de inicio de sesión.
 */
export async function ensureDefaultUser(repo) {
  const users = await repo.listEntity('users');
  if (users.length > 0) {
    const preferred = users.find((u) => u.role === 'admin' && u.active !== false) || users[0];
    const full = await repo.getEntity('users', preferred.id);
    if (full) return full;
  }

  const admin = await repo.createEntity(
    'users',
    {
      id: generateId('usr'),
      fullName: 'Administrador',
      email: 'admin@inmobiliaria.local',
      phone: '',
      role: 'admin',
      active: true,
      passwordHash: '',
    },
    (u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone || '',
      role: u.role,
      active: u.active,
      createdAt: u.createdAt,
    })
  );

  const existingRoles = await repo.getJson('data/settings/roles.json', null);
  if (!existingRoles) {
    await repo.putJson('data/settings/roles.json', DEFAULT_ROLES);
  }
  const existingAgency = await repo.getJson('data/settings/agency.json', null);
  if (!existingAgency) {
    await repo.putJson('data/settings/agency.json', {
      name: 'Gestión Inmobiliaria',
      legalName: '',
      cuit: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      currencyDefault: 'USD',
      commissionDefaultPercent: 3,
    });
  }

  return admin;
}

export async function handleAuth(ctx) {
  const { repo, path, method, corsHeaders } = ctx;

  // GET /api/auth/status — acceso directo sin login
  if (path === '/api/auth/status' && method === 'GET') {
    const user = await ensureDefaultUser(repo);
    const agency = await repo.getJson('data/settings/agency.json', {
      name: 'Gestión Inmobiliaria',
      currencyDefault: 'USD',
    });
    const roles = await getRolesConfig(repo);
    return jsonResponse(
      {
        needsSetup: false,
        authenticated: true,
        user: sanitizeUser(user),
        permissions: roles[user.role]?.permissions || ['*'],
        csrfToken: null,
        agency,
      },
      200,
      corsHeaders
    );
  }

  throw Errors.notFound('Ruta de autenticación no encontrada');
}

