import { Errors } from '../utils/errors.js';
import { nowIso } from '../utils/id.js';

const CACHE_TTL_MS = 30_000;
const bucketCaches = new WeakMap();

function getBucketCache(bucket) {
  let cache = bucketCaches.get(bucket);
  if (!cache) {
    cache = new Map();
    bucketCaches.set(bucket, cache);
  }
  return cache;
}

/**
 * Repositorio genérico sobre Cloudflare R2.
 * Implementa almacenamiento por ítem + índice liviano + control de concurrencia optimista (ETag y version)
 * + caché liviana en memoria por isolate con invalidación inmediata en cada escritura.
 */
export class R2Repository {
  constructor(bucket) {
    this.bucket = bucket;
    this.cache = getBucketCache(bucket);
  }

  _cacheGet(key) {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.ts > CACHE_TTL_MS) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.data;
  }

  _cacheSet(key, data) {
    this.cache.set(key, { data, ts: Date.now() });
  }

  _cacheDel(key) {
    this.cache.delete(key);
  }

  async getJsonWithMeta(key) {
    const obj = await this.bucket.get(key);
    if (!obj) {
      this._cacheDel(key);
      return { data: null, etag: null };
    }
    const text = await obj.text();
    try {
      const parsed = JSON.parse(text);
      this._cacheSet(key, parsed);
      return { data: parsed, etag: obj.etag || obj.httpEtag || null };
    } catch {
      throw new Error(`Archivo JSON corrupto en R2: ${key}`);
    }
  }

  async getJson(key, fallback = null) {
    const cached = this._cacheGet(key);
    if (cached !== undefined) {
      return cached !== null ? cached : fallback;
    }
    const { data } = await this.getJsonWithMeta(key);
    return data !== null ? data : fallback;
  }

  async putJson(key, value, { etagMatches = null } = {}) {
    const body = JSON.stringify(value);
    const options = {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
    };
    if (etagMatches) {
      options.onlyIf = { etagMatches };
    }
    const result = await this.bucket.put(key, body, options);
    if (!result) {
      this._cacheDel(key);
      throw Errors.conflict('Conflicto de escritura concurrente. Por favor recargá e intentá nuevamente.');
    }
    this._cacheSet(key, value);
    return result;
  }

  async deleteKey(key) {
    await this.bucket.delete(key);
    this._cacheDel(key);
  }

  /**
   * Actualiza un documento JSON con reintentos ante conflicto de ETag (para índices y contadores).
   */
  async updateJsonAtomic(key, fallback, mutator, maxRetries = 5) {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const { data, etag } = await this.getJsonWithMeta(key);
      const current = data !== null ? structuredClone(data) : structuredClone(fallback);
      const updated = await mutator(current);
      try {
        await this.putJson(key, updated, etag ? { etagMatches: etag } : {});
        return updated;
      } catch (err) {
        if (err.status === 409 && attempt < maxRetries - 1) {
          continue;
        }
        throw err;
      }
    }
    throw Errors.conflict('No se pudo completar la escritura concurrente tras varios intentos.');
  }

  // --- Operaciones sobre entidades (data/{entity}/items/{id}.json + data/{entity}/index.json) ---

  itemKey(entity, id) {
    return `data/${entity}/items/${id}.json`;
  }

  indexKey(entity) {
    return `data/${entity}/index.json`;
  }

  async listEntity(entity) {
    const index = await this.getJson(this.indexKey(entity), { items: [] });
    return Array.isArray(index.items) ? index.items : [];
  }

  async getEntity(entity, id) {
    return this.getJson(this.itemKey(entity, id), null);
  }

  async createEntity(entity, item, summaryBuilder = (x) => x) {
    const now = nowIso();
    const record = {
      ...item,
      version: 1,
      createdAt: item.createdAt || now,
      updatedAt: now,
    };
    await this.putJson(this.itemKey(entity, record.id), record);
    const summary = summaryBuilder(record);
    await this.updateJsonAtomic(this.indexKey(entity), { items: [] }, (idx) => {
      const items = Array.isArray(idx.items) ? idx.items : [];
      items.push(summary);
      return { items, updatedAt: now };
    });
    return record;
  }

  async updateEntity(entity, id, updater, { expectedVersion = null, summaryBuilder = (x) => x } = {}) {
    const key = this.itemKey(entity, id);
    const { data: current, etag } = await this.getJsonWithMeta(key);
    if (!current) {
      throw Errors.notFound(`Registro no encontrado (${entity}/${id})`);
    }
    if (expectedVersion !== null && expectedVersion !== undefined && Number(expectedVersion) !== current.version) {
      throw Errors.conflict(
        'El registro fue modificado por otro usuario. Recargá los datos antes de guardar.',
        { currentVersion: current.version, expectedVersion: Number(expectedVersion) }
      );
    }

    const updated = await updater(structuredClone(current));
    const now = nowIso();
    const nextRecord = {
      ...updated,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: now,
      version: (current.version || 1) + 1,
    };

    await this.putJson(key, nextRecord, etag ? { etagMatches: etag } : {});

    const summary = summaryBuilder(nextRecord);
    await this.updateJsonAtomic(this.indexKey(entity), { items: [] }, (idx) => {
      const items = Array.isArray(idx.items) ? idx.items : [];
      const pos = items.findIndex((i) => i.id === id);
      if (pos >= 0) items[pos] = summary;
      else items.push(summary);
      return { items, updatedAt: now };
    });

    return nextRecord;
  }

  async deleteEntity(entity, id) {
    const existing = await this.getEntity(entity, id);
    if (!existing) {
      throw Errors.notFound(`Registro no encontrado (${entity}/${id})`);
    }
    await this.deleteKey(this.itemKey(entity, id));
    await this.updateJsonAtomic(this.indexKey(entity), { items: [] }, (idx) => ({
      items: (idx.items || []).filter((i) => i.id !== id),
      updatedAt: nowIso(),
    }));
    return existing;
  }

  async nextSequenceCode(counterName, prefix, padLength = 4) {
    let nextVal = 1;
    await this.updateJsonAtomic('data/settings/counters.json', {}, (counters) => {
      nextVal = (counters[counterName] || 0) + 1;
      counters[counterName] = nextVal;
      return counters;
    });
    return `${prefix}-${String(nextVal).padStart(padLength, '0')}`;
  }

  // --- Operaciones binarias (imágenes, videos, documentos) ---

  async putBinary(key, arrayBuffer, contentType, customMetadata = {}) {
    return this.bucket.put(key, arrayBuffer, {
      httpMetadata: { contentType },
      customMetadata,
    });
  }

  async getBinary(key) {
    return this.bucket.get(key);
  }

  async listPrefix(prefix) {
    const keys = [];
    let cursor;
    do {
      const res = await this.bucket.list({ prefix, cursor });
      for (const obj of res.objects || []) {
        keys.push({ key: obj.key, size: obj.size, uploaded: obj.uploaded });
      }
      cursor = res.truncated ? res.cursor : undefined;
    } while (cursor);
    return keys;
  }
}

