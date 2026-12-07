import { Errors } from '../../utils/errors.js';
import { jsonResponse } from '../../utils/response.js';
import { optionalString, readJsonBody, requireEnum, requireString } from '../../utils/validation.js';
import { generateId } from '../../utils/id.js';
import { requirePermission } from '../../middleware/permissions.js';

const TASK_PRIORITIES = ['baja', 'media', 'alta', 'urgente'];
const TASK_STATUSES = ['pendiente', 'en_progreso', 'completada', 'cancelada'];
const RELATED_TYPES = ['', 'property', 'client', 'operation'];

const taskSummary = (t) => ({
  id: t.id,
  title: t.title,
  description: t.description,
  assigneeId: t.assigneeId,
  dueDate: t.dueDate,
  priority: t.priority,
  status: t.status,
  relatedType: t.relatedType,
  relatedId: t.relatedId,
  version: t.version,
  createdAt: t.createdAt,
});

export async function handleTasks(ctx) {
  const { request, url, repo, path, method, corsHeaders, auth } = ctx;
  const idMatch = path.match(/^\/api\/tasks\/([^/]+)$/);

  // GET /api/tasks
  if (path === '/api/tasks' && method === 'GET') {
    await requirePermission(repo, auth.user, 'tasks:read');
    let items = await repo.listEntity('tasks');
    const status = url.searchParams.get('status') || '';
    const priority = url.searchParams.get('priority') || '';
    const assigneeId = url.searchParams.get('assigneeId') || '';

    if (status) items = items.filter((t) => t.status === status);
    if (priority) items = items.filter((t) => t.priority === priority);
    if (assigneeId) items = items.filter((t) => t.assigneeId === assigneeId);

    items.sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
    return jsonResponse({ items }, 200, corsHeaders);
  }

  // POST /api/tasks
  if (path === '/api/tasks' && method === 'POST') {
    await requirePermission(repo, auth.user, 'tasks:write');
    const body = await readJsonBody(request);
    const title = requireString(body.title, 'Título', { min: 2, max: 160 });
    const priority = requireEnum(body.priority || 'media', TASK_PRIORITIES, 'Prioridad');
    const status = requireEnum(body.status || 'pendiente', TASK_STATUSES, 'Estado');
    const relatedType = requireEnum(body.relatedType || '', RELATED_TYPES, 'Tipo de relación');

    const record = await repo.createEntity(
      'tasks',
      {
        id: generateId('tsk'),
        title,
        description: optionalString(body.description, { max: 2000 }),
        assigneeId: optionalString(body.assigneeId, { max: 60 }) || auth.user.id,
        dueDate: optionalString(body.dueDate, { max: 30 }) || null,
        priority,
        status,
        relatedType: relatedType || null,
        relatedId: relatedType ? optionalString(body.relatedId, { max: 60 }) || null : null,
      },
      taskSummary
    );

    return jsonResponse({ item: record }, 201, corsHeaders);
  }

  // PUT /api/tasks/:id
  if (idMatch && method === 'PUT') {
    await requirePermission(repo, auth.user, 'tasks:write');
    const id = idMatch[1];
    const body = await readJsonBody(request);

    const updated = await repo.updateEntity(
      'tasks',
      id,
      (cur) => {
        const relType = body.relatedType !== undefined ? requireEnum(body.relatedType || '', RELATED_TYPES, 'Tipo de relación') : cur.relatedType || '';
        return {
          ...cur,
          title: body.title !== undefined ? requireString(body.title, 'Título', { min: 2, max: 160 }) : cur.title,
          description: body.description !== undefined ? optionalString(body.description, { max: 2000 }) : cur.description,
          assigneeId: body.assigneeId !== undefined ? optionalString(body.assigneeId, { max: 60 }) : cur.assigneeId,
          dueDate: body.dueDate !== undefined ? optionalString(body.dueDate, { max: 30 }) || null : cur.dueDate,
          priority: body.priority ? requireEnum(body.priority, TASK_PRIORITIES, 'Prioridad') : cur.priority,
          status: body.status ? requireEnum(body.status, TASK_STATUSES, 'Estado') : cur.status,
          relatedType: relType || null,
          relatedId: relType ? (body.relatedId !== undefined ? optionalString(body.relatedId, { max: 60 }) || null : cur.relatedId) : null,
        };
      },
      { expectedVersion: body.expectedVersion, summaryBuilder: taskSummary }
    );

    return jsonResponse({ item: updated }, 200, corsHeaders);
  }

  // DELETE /api/tasks/:id
  if (idMatch && method === 'DELETE') {
    await requirePermission(repo, auth.user, 'tasks:delete');
    await repo.deleteEntity('tasks', idMatch[1]);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  throw Errors.notFound('Ruta de tareas no encontrada');
}

