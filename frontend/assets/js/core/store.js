/**
 * Estado global liviano de la sesión y configuración de agencia.
 */
export const store = {
  user: null,
  permissions: [],
  agency: { name: 'Gestión Inmobiliaria', currencyDefault: 'USD' },
};

export function can(permission) {
  if (!store.user) return false;
  const perms = store.permissions || [];
  if (perms.includes('*') || perms.includes(permission)) return true;
  const [mod] = permission.split(':');
  return perms.includes(`${mod}:*`);
}
