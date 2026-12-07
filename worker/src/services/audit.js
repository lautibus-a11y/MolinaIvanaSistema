import { generateId, nowIso } from '../utils/id.js';

const AUDIT_KEY = 'data/audit/log.json';
const MAX_AUDIT_ENTRIES = 500;

/**
 * Registra acciones relevantes del sistema en R2.
 */
export async function logAudit(repo, { userId, userName, action, entity, entityId, detail = '' }) {
  try {
    await repo.updateJsonAtomic(AUDIT_KEY, { entries: [] }, (doc) => {
      const entries = Array.isArray(doc.entries) ? doc.entries : [];
      entries.unshift({
        id: generateId('aud'),
        date: nowIso(),
        userId: userId || 'system',
        userName: userName || 'Sistema',
        action,
        entity,
        entityId: entityId || null,
        detail,
      });
      return { entries: entries.slice(0, MAX_AUDIT_ENTRIES) };
    });
  } catch (err) {
    console.error('[Audit Log Error]', err);
  }
}

export async function getAuditLog(repo, limit = 100) {
  const doc = await repo.getJson(AUDIT_KEY, { entries: [] });
  return (doc.entries || []).slice(0, limit);
}

