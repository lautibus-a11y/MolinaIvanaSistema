import { jsonResponse } from '../../utils/response.js';
import { requirePermission } from '../../middleware/permissions.js';

export async function handleDashboard(ctx) {
  const { repo, corsHeaders, auth } = ctx;
  await requirePermission(repo, auth.user, 'dashboard:read');

  const [properties, clients, interested, operations, visits, tasks, documents] = await Promise.all([
    repo.listEntity('properties'),
    repo.listEntity('clients'),
    repo.listEntity('interested'),
    repo.listEntity('operations'),
    repo.listEntity('visits'),
    repo.listEntity('tasks'),
    repo.listEntity('documents'),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const in15Days = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const byStatus = {};
  for (const p of properties) {
    byStatus[p.status] = (byStatus[p.status] || 0) + 1;
  }

  const activeInterested = interested.filter((i) => i.status === 'activo' || i.status === 'en_seguimiento');
  const activeOperations = operations.filter((o) => !['concretada', 'cancelada'].includes(o.status));
  const upcomingVisits = visits
    .filter((v) => v.status === 'programada' && (v.date || '') >= today)
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
    .slice(0, 6);

  const pendingTasks = tasks
    .filter((t) => t.status === 'pendiente' || t.status === 'en_progreso')
    .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));

  // Alertas reales del sistema
  const alerts = [];
  const overdueTasks = pendingTasks.filter((t) => t.dueDate && t.dueDate < today);
  if (overdueTasks.length > 0) {
    alerts.push({
      severity: 'high',
      title: `${overdueTasks.length} tarea(s) vencida(s)`,
      detail: overdueTasks[0].title,
      link: '#/tasks',
    });
  }

  const expiringDocs = documents.filter(
    (d) => d.expirationDate && d.expirationDate >= today && d.expirationDate <= in15Days
  );
  if (expiringDocs.length > 0) {
    alerts.push({
      severity: 'medium',
      title: `${expiringDocs.length} documento(s) vencen en los próximos 15 días`,
      detail: expiringDocs[0].title,
      link: '#/documents',
    });
  }

  const overdueFollowUps = activeInterested.filter((i) => i.nextFollowUp && i.nextFollowUp < today);
  if (overdueFollowUps.length > 0) {
    alerts.push({
      severity: 'medium',
      title: `${overdueFollowUps.length} seguimiento(s) de interesados atrasado(s)`,
      detail: overdueFollowUps[0].fullName,
      link: '#/interested',
    });
  }

  return jsonResponse(
    {
      kpis: {
        totalProperties: properties.length,
        availableProperties: byStatus.disponible || 0,
        reservedProperties: byStatus.reservada || 0,
        soldProperties: byStatus.vendida || 0,
        rentedProperties: byStatus.alquilada || 0,
        totalClients: clients.length,
        activeInterested: activeInterested.length,
        activeOperations: activeOperations.length,
        upcomingVisitsCount: visits.filter((v) => v.status === 'programada' && (v.date || '') >= today).length,
        pendingTasksCount: pendingTasks.length,
      },
      propertiesByStatus: byStatus,
      upcomingVisits,
      pendingTasks: pendingTasks.slice(0, 6),
      recentProperties: [...properties]
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .slice(0, 4),
      alerts,
    },
    200,
    corsHeaders
  );
}

