import { jsonResponse } from '../../utils/response.js';
import { sanitizeUser } from '../../middleware/auth.js';
import { getRolesConfig } from '../../middleware/permissions.js';

/**
 * GET /api/bootstrap
 * Devuelve en una sola llamada paralela el estado inicial completo (usuario, permisos,
 * configuración de agencia e índices livianos de todas las entidades en R2) para hidratar
 * el store en memoria del frontend.
 */
export async function handleBootstrap(ctx) {
  const { repo, corsHeaders, auth } = ctx;

  const [
    roles,
    agency,
    properties,
    clients,
    interested,
    operations,
    visits,
    tasks,
    finances,
    documents,
    users,
  ] = await Promise.all([
    getRolesConfig(repo),
    repo.getJson('data/settings/agency.json', {
      name: 'Gestión Inmobiliaria',
      currencyDefault: 'USD',
      commissionDefaultPercent: 3,
    }),
    repo.listEntity('properties'),
    repo.listEntity('clients'),
    repo.listEntity('interested'),
    repo.listEntity('operations'),
    repo.listEntity('visits'),
    repo.listEntity('tasks'),
    repo.listEntity('finances'),
    repo.listEntity('documents'),
    repo.listEntity('users'),
  ]);

  return jsonResponse(
    {
      auth: {
        needsSetup: false,
        authenticated: true,
        user: sanitizeUser(auth.user),
        permissions: roles[auth.user.role]?.permissions || ['*'],
        agency,
      },
      entities: {
        properties,
        clients,
        interested,
        operations,
        visits,
        tasks,
        finances,
        documents,
        users,
      },
    },
    200,
    corsHeaders
  );
}
