/**
 * Estado global liviano de la sesión y catálogos compartidos.
 */
export const store = {
  user: null,
  permissions: [],
  agency: { name: 'Inmobiliaria', currencyDefault: 'USD' },
  needsSetup: false,
  users: [],
  clients: [],
  propertiesIndex: [],
};

export function can(permission) {
  if (!store.user) return false;
  const perms = store.permissions || [];
  if (perms.includes('*') || perms.includes(permission)) return true;
  const [mod] = permission.split(':');
  return perms.includes(`${mod}:*`);
}

