import { nowIso } from '../utils/id.js';
import { Errors } from '../utils/errors.js';

const ENTITIES = [
  'properties',
  'clients',
  'interested',
  'operations',
  'visits',
  'tasks',
  'finances',
  'documents',
  'users',
];

/**
 * Servicio de copias de seguridad JSON en R2 (backups/).
 */
export async function createBackup(repo, user) {
  const timestamp = nowIso().replace(/[:.]/g, '-');
  const key = `backups/backup-${timestamp}.json`;

  const snapshot = {
    createdAt: nowIso(),
    createdBy: user?.email || 'system',
    entities: {},
    settings: {
      agency: await repo.getJson('data/settings/agency.json', null),
      roles: await repo.getJson('data/settings/roles.json', null),
      counters: await repo.getJson('data/settings/counters.json', {}),
    },
  };

  for (const entity of ENTITIES) {
    const index = await repo.listEntity(entity);
    const items = [];
    for (const entry of index) {
      const full = await repo.getEntity(entity, entry.id);
      if (full) items.push(full);
    }
    snapshot.entities[entity] = { index, items };
  }

  await repo.putJson(key, snapshot);
  return {
    key,
    createdAt: snapshot.createdAt,
    counts: Object.fromEntries(ENTITIES.map((e) => [e, snapshot.entities[e].items.length])),
  };
}

export async function listBackups(repo) {
  const list = await repo.listPrefix('backups/');
  return list
    .filter((o) => o.key.endsWith('.json'))
    .sort((a, b) => (b.key > a.key ? 1 : -1));
}

export async function restoreBackup(repo, key) {
  if (!key || !key.startsWith('backups/') || !key.endsWith('.json')) {
    throw Errors.badRequest('Clave de backup inválida');
  }
  const snapshot = await repo.getJson(key, null);
  if (!snapshot || !snapshot.entities) {
    throw Errors.notFound('Backup no encontrado o inválido');
  }

  for (const entity of ENTITIES) {
    const bundle = snapshot.entities[entity];
    if (!bundle) continue;
    for (const item of bundle.items || []) {
      await repo.putJson(repo.itemKey(entity, item.id), item);
    }
    await repo.putJson(repo.indexKey(entity), {
      items: bundle.index || [],
      updatedAt: nowIso(),
    });
  }

  if (snapshot.settings?.agency) {
    await repo.putJson('data/settings/agency.json', snapshot.settings.agency);
  }
  if (snapshot.settings?.roles) {
    await repo.putJson('data/settings/roles.json', snapshot.settings.roles);
  }
  if (snapshot.settings?.counters) {
    await repo.putJson('data/settings/counters.json', snapshot.settings.counters);
  }

  return { restored: true, key };
}

