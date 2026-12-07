import { Errors } from '../utils/errors.js';

export const ALL_MODULES = [
  'dashboard',
  'properties',
  'clients',
  'interested',
  'operations',
  'visits',
  'tasks',
  'finances',
  'documents',
  'reports',
  'users',
  'settings',
];

export const DEFAULT_ROLES = {
  admin: {
    name: 'Administrador',
    description: 'Acceso completo a todos los módulos y configuración del sistema.',
    permissions: ['*'],
  },
  gerente: {
    name: 'Gerente',
    description: 'Gestión comercial, operativa, financiera y reportes.',
    permissions: [
      'dashboard:read',
      'properties:*',
      'clients:*',
      'interested:*',
      'operations:*',
      'visits:*',
      'tasks:*',
      'finances:*',
      'documents:*',
      'reports:read',
      'users:read',
      'settings:read',
    ],
  },
  agente: {
    name: 'Agente Inmobiliario',
    description: 'Gestión de propiedades, clientes, interesados, operaciones, visitas y tareas.',
    permissions: [
      'dashboard:read',
      'properties:read',
      'properties:write',
      'clients:read',
      'clients:write',
      'interested:*',
      'operations:read',
      'operations:write',
      'visits:*',
      'tasks:*',
      'documents:read',
      'documents:write',
      'reports:read',
    ],
  },
  administrativo: {
    name: 'Administrativo',
    description: 'Gestión de finanzas, documentación, consultas y reportes.',
    permissions: [
      'dashboard:read',
      'properties:read',
      'clients:read',
      'clients:write',
      'interested:read',
      'operations:read',
      'visits:read',
      'tasks:*',
      'finances:*',
      'documents:*',
      'reports:read',
    ],
  },
};

export async function getRolesConfig(repo) {
  const stored = await repo.getJson('data/settings/roles.json', null);
  return stored || structuredClone(DEFAULT_ROLES);
}

export function hasPermission(rolePermissions, required) {
  if (!Array.isArray(rolePermissions)) return false;
  if (rolePermissions.includes('*')) return true;
  if (rolePermissions.includes(required)) return true;
  const [mod] = required.split(':');
  if (rolePermissions.includes(`${mod}:*`)) return true;
  return false;
}

export async function requirePermission(repo, user, permission) {
  if (!user) throw Errors.unauthorized();
  const roles = await getRolesConfig(repo);
  const roleDef = roles[user.role];
  if (!roleDef || !hasPermission(roleDef.permissions, permission)) {
    throw Errors.forbidden(`Permiso requerido: ${permission}`);
  }
}

