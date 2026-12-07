import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import { optionalNumber, optionalString, readJsonBody, requireString } from '../../utils/validation.js';
import { ALL_MODULES, getRolesConfig, requirePermission } from '../../middleware/permissions.js';
import { createBackup, listBackups, restoreBackup } from '../../services/backup.js';
import { getAuditLog, logAudit } from '../../services/audit.js';

export async function handleSettings(ctx) {
  const { request, repo, path, method, corsHeaders, auth } = ctx;

  // GET /api/settings
  if (path === '/api/settings' && method === 'GET') {
    await requirePermission(repo, auth.user, 'settings:read');
    const agency = await repo.getJson('data/settings/agency.json', {
      name: 'Inmobiliaria',
      legalName: '',
      cuit: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      currencyDefault: 'USD',
      commissionDefaultPercent: 3,
    });
    const roles = await getRolesConfig(repo);
    const backups = await listBackups(repo);
    const audit = await getAuditLog(repo, 50);
    return jsonResponse({ agency, roles, modules: ALL_MODULES, backups, audit }, 200, corsHeaders);
  }

  // PUT /api/settings/agency
  if (path === '/api/settings/agency' && method === 'PUT') {
    await requirePermission(repo, auth.user, 'settings:write');
    const body = await readJsonBody(request);
    const agency = {
      name: requireString(body.name, 'Nombre de la inmobiliaria', { min: 2, max: 140 }),
      legalName: optionalString(body.legalName, { max: 160 }),
      cuit: optionalString(body.cuit, { max: 40 }),
      phone: optionalString(body.phone, { max: 60 }),
      email: optionalString(body.email, { max: 120 }),
      address: optionalString(body.address, { max: 200 }),
      city: optionalString(body.city, { max: 100 }),
      currencyDefault: ['USD', 'ARS', 'EUR'].includes(body.currencyDefault) ? body.currencyDefault : 'USD',
      commissionDefaultPercent: optionalNumber(body.commissionDefaultPercent, 'Comisión por defecto', {
        min: 0,
        max: 50,
        allowNull: false,
      }),
    };
    await repo.putJson('data/settings/agency.json', agency);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'update',
      entity: 'settings',
      detail: 'Datos de la inmobiliaria actualizados',
    });
    return jsonResponse({ agency }, 200, corsHeaders);
  }

  // PUT /api/settings/roles
  if (path === '/api/settings/roles' && method === 'PUT') {
    await requirePermission(repo, auth.user, 'settings:write');
    const body = await readJsonBody(request);
    if (!body.roles || typeof body.roles !== 'object') {
      throw Errors.unprocessable('Se requiere un mapa de roles válido');
    }
    const current = await getRolesConfig(repo);
    const next = { ...current };
    for (const [key, def] of Object.entries(body.roles)) {
      if (key === 'admin') {
        next.admin = { name: 'Administrador', description: def.description || current.admin.description, permissions: ['*'] };
        continue;
      }
      if (!def || !Array.isArray(def.permissions)) continue;
      next[key] = {
        name: optionalString(def.name || key, { max: 60 }) || key,
        description: optionalString(def.description, { max: 200 }),
        permissions: def.permissions.filter((p) => typeof p === 'string'),
      };
    }
    await repo.putJson('data/settings/roles.json', next);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'update',
      entity: 'roles',
      detail: 'Permisos de roles actualizados',
    });
    return jsonResponse({ roles: next }, 200, corsHeaders);
  }

  // POST /api/settings/backups
  if (path === '/api/settings/backups' && method === 'POST') {
    await requirePermission(repo, auth.user, 'settings:write');
    const result = await createBackup(repo, auth.user);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'backup',
      entity: 'settings',
      detail: `Backup creado: ${result.key}`,
    });
    return jsonResponse({ backup: result }, 201, corsHeaders);
  }

  // POST /api/settings/backups/restore
  if (path === '/api/settings/backups/restore' && method === 'POST') {
    await requirePermission(repo, auth.user, 'settings:write');
    const body = await readJsonBody(request);
    const key = requireString(body.key, 'Clave de backup');
    const result = await restoreBackup(repo, key);
    await logAudit(repo, {
      userId: auth.user.id,
      userName: auth.user.fullName,
      action: 'restore',
      entity: 'settings',
      detail: `Backup restaurado: ${key}`,
    });
    return jsonResponse(result, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de configuración no encontrada');
}

