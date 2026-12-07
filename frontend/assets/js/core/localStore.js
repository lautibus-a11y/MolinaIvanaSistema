/**
 * Store local en memoria hidratado desde GET /api/bootstrap.
 * Resuelve en 0 ms todas las lecturas de listados, filtros, Dashboard y Reportes,
 * manteniendo Cloudflare Worker + R2 como única fuente de verdad para escrituras.
 */
let hydrated = false;
let lastSyncAt = 0;
let entities = {
  properties: [],
  clients: [],
  interested: [],
  operations: [],
  visits: [],
  tasks: [],
  finances: [],
  documents: [],
  users: [],
};

const detailCache = new Map();

export function isHydrated() {
  return hydrated;
}

export function getLastSyncAt() {
  return lastSyncAt;
}

export function applyBootstrapData(payload) {
  if (!payload || !payload.entities) return;
  entities = {
    properties: payload.entities.properties || [],
    clients: payload.entities.clients || [],
    interested: payload.entities.interested || [],
    operations: payload.entities.operations || [],
    visits: payload.entities.visits || [],
    tasks: payload.entities.tasks || [],
    finances: payload.entities.finances || [],
    documents: payload.entities.documents || [],
    users: payload.entities.users || [],
  };
  detailCache.clear();
  hydrated = true;
  lastSyncAt = Date.now();
}

export function getCachedDetail(path) {
  return detailCache.has(path) ? structuredClone(detailCache.get(path)) : null;
}

export function setCachedDetail(path, data) {
  detailCache.set(path, data);
}

export function clearDetailCache() {
  detailCache.clear();
}

/**
 * Actualiza el store local en 0 ms tras una escritura exitosa sin bloquear en /api/bootstrap.
 * Devuelve true si pudo aplicarse localmente; false si conviene re-hidratar completo.
 */
export function patchLocalMutation(method, rawPath, result) {
  if (!hydrated) return false;
  const pathname = new URL(rawPath, 'http://local.app').pathname.replace(/\/+$/, '');
  const parts = pathname.split('/').filter(Boolean); // ['api', entity, id?, ...]
  if (parts[0] !== 'api') return false;
  const entity = parts[1];
  const id = parts[2];

  if (!Object.prototype.hasOwnProperty.call(entities, entity)) {
    return false;
  }

  detailCache.clear();

  if (method === 'DELETE' && id && parts.length === 3) {
    entities[entity] = entities[entity].filter((item) => item.id !== id);
    return true;
  }

  const item = result?.item;
  if (!item || !item.id) return false;

  // Para propiedades, mantener el formato liviano del índice (con primaryPhotoId y photoCount)
  let entry = item;
  if (entity === 'properties') {
    const photos = Array.isArray(item.photos) ? item.photos : [];
    const primary = photos.find((ph) => ph.isPrimary) || photos[0] || null;
    entry = {
      id: item.id,
      code: item.code,
      title: item.title,
      type: item.type,
      operationType: item.operationType,
      price: item.price,
      currency: item.currency,
      rentPrice: item.rentPrice ?? null,
      rentCurrency: item.rentCurrency || 'ARS',
      address: item.address,
      city: item.city,
      province: item.province,
      totalArea: item.totalArea,
      coveredArea: item.coveredArea,
      rooms: item.rooms,
      bedrooms: item.bedrooms,
      bathrooms: item.bathrooms,
      garage: Boolean(item.garage),
      ownerId: item.ownerId || null,
      agentId: item.agentId || null,
      status: item.status,
      primaryPhotoId: primary ? primary.id : null,
      photoCount: photos.length,
      version: item.version,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  const list = entities[entity];
  const idx = list.findIndex((x) => x.id === entry.id);
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);

  // Operaciones pueden sincronizar el estado de una propiedad en el backend -> refresco en segundo plano
  return entity !== 'operations';
}

/**
 * Resuelve consultas GET de lectura pura desde memoria en 0 ms.
 * Devuelve undefined si la ruta debe ir al Worker (ej. /api/settings o detalles no cacheados).
 */
export function resolveFromLocalStore(rawPath) {
  if (!hydrated) return undefined;

  const url = new URL(rawPath, 'http://local.app');
  const pathname = url.pathname.replace(/\/+$/, '');
  const sp = url.searchParams;

  // --- /api/properties ---
  if (pathname === '/api/properties') {
    let items = [...entities.properties];
    const q = (sp.get('q') || '').trim().toLowerCase();
    const type = sp.get('type') || '';
    const operationType = sp.get('operationType') || '';
    const status = sp.get('status') || '';
    const city = (sp.get('city') || '').trim().toLowerCase();
    const ownerId = sp.get('ownerId') || '';
    const sort = sp.get('sort') || 'newest';
    const page = Math.max(1, Number(sp.get('page') || 1));
    const pageSize = Math.min(100, Math.max(1, Number(sp.get('pageSize') || 12)));

    if (q) {
      items = items.filter(
        (p) =>
          (p.code || '').toLowerCase().includes(q) ||
          (p.title || '').toLowerCase().includes(q) ||
          (p.address || '').toLowerCase().includes(q) ||
          (p.city || '').toLowerCase().includes(q)
      );
    }
    if (type) items = items.filter((p) => p.type === type);
    if (operationType) items = items.filter((p) => p.operationType === operationType || p.operationType === 'ambas');
    if (status) items = items.filter((p) => p.status === status);
    if (city) items = items.filter((p) => (p.city || '').toLowerCase().includes(city));
    if (ownerId) items = items.filter((p) => p.ownerId === ownerId);

    switch (sort) {
      case 'price_asc':
        items.sort((a, b) => (a.price || 0) - (b.price || 0));
        break;
      case 'price_desc':
        items.sort((a, b) => (b.price || 0) - (a.price || 0));
        break;
      case 'code':
        items.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
        break;
      case 'oldest':
        items.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        break;
      default:
        items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const start = (page - 1) * pageSize;
    return structuredClone({
      items: items.slice(start, start + pageSize),
      pagination: { page, pageSize, total, totalPages },
    });
  }

  // --- /api/clients ---
  if (pathname === '/api/clients') {
    let items = [...entities.clients];
    const q = (sp.get('q') || '').trim().toLowerCase();
    const role = sp.get('role') || '';
    if (q) {
      items = items.filter(
        (c) =>
          (c.fullName || '').toLowerCase().includes(q) ||
          (c.dni || '').toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q)
      );
    }
    if (role) items = items.filter((c) => Array.isArray(c.roles) && c.roles.includes(role));
    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return structuredClone({ items });
  }

  // --- /api/interested ---
  if (pathname === '/api/interested') {
    let items = [...entities.interested];
    const q = (sp.get('q') || '').trim().toLowerCase();
    const status = sp.get('status') || '';
    const opType = sp.get('operationType') || '';
    const propertyId = sp.get('propertyId') || '';
    if (q) {
      items = items.filter(
        (i) =>
          (i.fullName || '').toLowerCase().includes(q) ||
          (i.desiredLocation || '').toLowerCase().includes(q) ||
          (i.phone || '').toLowerCase().includes(q)
      );
    }
    if (status) items = items.filter((i) => i.status === status);
    if (opType) items = items.filter((i) => i.operationType === opType);
    if (propertyId) items = items.filter((i) => (i.propertyIds || []).includes(propertyId));
    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return structuredClone({ items });
  }

  // --- /api/operations ---
  if (pathname === '/api/operations') {
    let items = [...entities.operations];
    const status = sp.get('status') || '';
    const opType = sp.get('operationType') || '';
    const propertyId = sp.get('propertyId') || '';
    if (status) items = items.filter((o) => o.status === status);
    if (opType) items = items.filter((o) => o.operationType === opType);
    if (propertyId) items = items.filter((o) => o.propertyId === propertyId);
    items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return structuredClone({ items });
  }

  // --- /api/visits ---
  if (pathname === '/api/visits') {
    let items = [...entities.visits];
    const from = sp.get('from') || '';
    const to = sp.get('to') || '';
    const status = sp.get('status') || '';
    const eventType = sp.get('eventType') || '';
    const agentId = sp.get('agentId') || '';
    if (from) items = items.filter((v) => (v.date || '') >= from);
    if (to) items = items.filter((v) => (v.date || '') <= to);
    if (status) items = items.filter((v) => v.status === status);
    if (eventType) items = items.filter((v) => v.eventType === eventType);
    if (agentId) items = items.filter((v) => v.agentId === agentId);
    items.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    return structuredClone({ items });
  }

  // --- /api/tasks ---
  if (pathname === '/api/tasks') {
    let items = [...entities.tasks];
    const status = sp.get('status') || '';
    const priority = sp.get('priority') || '';
    const assigneeId = sp.get('assigneeId') || '';
    if (status) items = items.filter((t) => t.status === status);
    if (priority) items = items.filter((t) => t.priority === priority);
    if (assigneeId) items = items.filter((t) => t.assigneeId === assigneeId);
    items.sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
    return structuredClone({ items });
  }

  // --- /api/finances ---
  if (pathname === '/api/finances') {
    let items = [...entities.finances];
    const type = sp.get('type') || '';
    const category = sp.get('category') || '';
    const currency = sp.get('currency') || '';
    const operationId = sp.get('operationId') || '';
    const from = sp.get('from') || '';
    const to = sp.get('to') || '';
    if (type) items = items.filter((f) => f.type === type);
    if (category) items = items.filter((f) => f.category === category);
    if (currency) items = items.filter((f) => f.currency === currency);
    if (operationId) items = items.filter((f) => f.operationId === operationId);
    if (from) items = items.filter((f) => (f.date || '') >= from);
    if (to) items = items.filter((f) => (f.date || '') <= to);
    items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const totalsByCurrency = {};
    for (const item of items) {
      if (item.status === 'anulado') continue;
      const cur = item.currency || 'USD';
      if (!totalsByCurrency[cur]) {
        totalsByCurrency[cur] = { ingresos: 0, egresos: 0, comisiones: 0, balance: 0 };
      }
      if (item.type === 'ingreso') {
        totalsByCurrency[cur].ingresos += item.amount || 0;
        if (item.category === 'comision') totalsByCurrency[cur].comisiones += item.amount || 0;
      } else {
        totalsByCurrency[cur].egresos += item.amount || 0;
      }
      totalsByCurrency[cur].balance = totalsByCurrency[cur].ingresos - totalsByCurrency[cur].egresos;
    }
    return structuredClone({ items, totalsByCurrency });
  }

  // --- /api/documents ---
  if (pathname === '/api/documents') {
    let items = [...entities.documents];
    const q = (sp.get('q') || '').trim().toLowerCase();
    const category = sp.get('category') || '';
    const propertyId = sp.get('propertyId') || '';
    const clientId = sp.get('clientId') || '';
    const operationId = sp.get('operationId') || '';
    if (q) {
      items = items.filter(
        (d) => (d.title || '').toLowerCase().includes(q) || (d.filename || '').toLowerCase().includes(q)
      );
    }
    if (category) items = items.filter((d) => d.category === category);
    if (propertyId) items = items.filter((d) => d.propertyId === propertyId);
    if (clientId) items = items.filter((d) => d.clientId === clientId);
    if (operationId) items = items.filter((d) => d.operationId === operationId);
    items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return structuredClone({ items });
  }

  // --- /api/users ---
  if (pathname === '/api/users') {
    return structuredClone({ items: entities.users });
  }

  // --- /api/dashboard ---
  if (pathname === '/api/dashboard') {
    const today = new Date().toISOString().slice(0, 10);
    const in15Days = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const byStatus = {};
    for (const p of entities.properties) {
      byStatus[p.status] = (byStatus[p.status] || 0) + 1;
    }
    const activeInterested = entities.interested.filter((i) => i.status === 'activo' || i.status === 'en_seguimiento');
    const activeOperations = entities.operations.filter((o) => !['concretada', 'cancelada'].includes(o.status));
    const upcomingVisits = entities.visits
      .filter((v) => v.status === 'programada' && (v.date || '') >= today)
      .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    const pendingTasks = entities.tasks
      .filter((t) => t.status === 'pendiente' || t.status === 'en_progreso')
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));

    const alerts = [];
    const overdueTasks = pendingTasks.filter((t) => t.dueDate && t.dueDate < today);
    if (overdueTasks.length > 0) {
      alerts.push({ severity: 'high', title: `${overdueTasks.length} tarea(s) vencida(s)`, detail: overdueTasks[0].title, link: '#/tasks' });
    }
    const expiringDocs = entities.documents.filter((d) => d.expirationDate && d.expirationDate >= today && d.expirationDate <= in15Days);
    if (expiringDocs.length > 0) {
      alerts.push({ severity: 'medium', title: `${expiringDocs.length} documento(s) vencen en los próximos 15 días`, detail: expiringDocs[0].title, link: '#/documents' });
    }
    const overdueFollowUps = activeInterested.filter((i) => i.nextFollowUp && i.nextFollowUp < today);
    if (overdueFollowUps.length > 0) {
      alerts.push({ severity: 'medium', title: `${overdueFollowUps.length} seguimiento(s) de interesados atrasado(s)`, detail: overdueFollowUps[0].fullName, link: '#/interested' });
    }

    return structuredClone({
      kpis: {
        totalProperties: entities.properties.length,
        availableProperties: byStatus.disponible || 0,
        reservedProperties: byStatus.reservada || 0,
        soldProperties: byStatus.vendida || 0,
        rentedProperties: byStatus.alquilada || 0,
        totalClients: entities.clients.length,
        activeInterested: activeInterested.length,
        activeOperations: activeOperations.length,
        upcomingVisitsCount: upcomingVisits.length,
        pendingTasksCount: pendingTasks.length,
      },
      propertiesByStatus: byStatus,
      upcomingVisits: upcomingVisits.slice(0, 6),
      pendingTasks: pendingTasks.slice(0, 6),
      recentProperties: [...entities.properties]
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .slice(0, 4),
      alerts,
    });
  }

  // --- /api/reports ---
  if (pathname === '/api/reports') {
    const propertiesByStatus = {};
    const propertiesByType = {};
    for (const p of entities.properties) {
      propertiesByStatus[p.status] = (propertiesByStatus[p.status] || 0) + 1;
      propertiesByType[p.type] = (propertiesByType[p.type] || 0) + 1;
    }

    const operationsByStatus = {};
    let completedCount = 0;
    let cancelledCount = 0;
    const commissionsByCurrency = {};
    for (const o of entities.operations) {
      operationsByStatus[o.status] = (operationsByStatus[o.status] || 0) + 1;
      if (o.status === 'concretada') {
        completedCount++;
        const cur = o.currency || 'USD';
        commissionsByCurrency[cur] = (commissionsByCurrency[cur] || 0) + (o.commissionAmount || 0);
      }
      if (o.status === 'cancelada') cancelledCount++;
    }

    const financesByCurrency = {};
    for (const f of entities.finances) {
      if (f.status === 'anulado') continue;
      const cur = f.currency || 'USD';
      if (!financesByCurrency[cur]) financesByCurrency[cur] = { ingresos: 0, egresos: 0, balance: 0 };
      if (f.type === 'ingreso') financesByCurrency[cur].ingresos += f.amount || 0;
      else financesByCurrency[cur].egresos += f.amount || 0;
      financesByCurrency[cur].balance = financesByCurrency[cur].ingresos - financesByCurrency[cur].egresos;
    }

    const agentActivity = entities.users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      role: u.role,
      properties: entities.properties.filter((p) => p.agentId === u.id).length,
      activeOperations: entities.operations.filter((o) => o.agentId === u.id && !['concretada', 'cancelada'].includes(o.status)).length,
      completedOperations: entities.operations.filter((o) => o.agentId === u.id && o.status === 'concretada').length,
      visits: entities.visits.filter((v) => v.agentId === u.id).length,
    }));

    return structuredClone({
      propertiesByStatus,
      propertiesByType,
      operationsSummary: {
        total: entities.operations.length,
        completed: completedCount,
        cancelled: cancelledCount,
        byStatus: operationsByStatus,
      },
      commissionsByCurrency,
      financesByCurrency,
      agentActivity,
    });
  }

  return undefined;
}
