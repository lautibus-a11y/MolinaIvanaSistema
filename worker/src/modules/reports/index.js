import { jsonResponse } from '../../utils/response.js';
import { requirePermission } from '../../middleware/permissions.js';

export async function handleReports(ctx) {
  const { repo, corsHeaders, auth } = ctx;
  await requirePermission(repo, auth.user, 'reports:read');

  const [properties, operations, finances, visits, users] = await Promise.all([
    repo.listEntity('properties'),
    repo.listEntity('operations'),
    repo.listEntity('finances'),
    repo.listEntity('visits'),
    repo.listEntity('users'),
  ]);

  const propertiesByStatus = {};
  const propertiesByType = {};
  for (const p of properties) {
    propertiesByStatus[p.status] = (propertiesByStatus[p.status] || 0) + 1;
    propertiesByType[p.type] = (propertiesByType[p.type] || 0) + 1;
  }

  const operationsByStatus = {};
  let completedCount = 0;
  let cancelledCount = 0;
  const commissionsByCurrency = {};

  for (const o of operations) {
    operationsByStatus[o.status] = (operationsByStatus[o.status] || 0) + 1;
    if (o.status === 'concretada') {
      completedCount++;
      const cur = o.currency || 'USD';
      commissionsByCurrency[cur] = (commissionsByCurrency[cur] || 0) + (o.commissionAmount || 0);
    }
    if (o.status === 'cancelada') cancelledCount++;
  }

  const financesByCurrency = {};
  for (const f of finances) {
    if (f.status === 'anulado') continue;
    const cur = f.currency || 'USD';
    if (!financesByCurrency[cur]) {
      financesByCurrency[cur] = { ingresos: 0, egresos: 0, balance: 0 };
    }
    if (f.type === 'ingreso') financesByCurrency[cur].ingresos += f.amount || 0;
    else financesByCurrency[cur].egresos += f.amount || 0;
    financesByCurrency[cur].balance = financesByCurrency[cur].ingresos - financesByCurrency[cur].egresos;
  }

  const agentActivity = users.map((u) => {
    const propsCount = properties.filter((p) => p.agentId === u.id).length;
    const opsActive = operations.filter((o) => o.agentId === u.id && !['concretada', 'cancelada'].includes(o.status)).length;
    const opsDone = operations.filter((o) => o.agentId === u.id && o.status === 'concretada').length;
    const visitsCount = visits.filter((v) => v.agentId === u.id).length;
    return {
      id: u.id,
      fullName: u.fullName,
      role: u.role,
      properties: propsCount,
      activeOperations: opsActive,
      completedOperations: opsDone,
      visits: visitsCount,
    };
  });

  return jsonResponse(
    {
      propertiesByStatus,
      propertiesByType,
      operationsSummary: {
        total: operations.length,
        completed: completedCount,
        cancelled: cancelledCount,
        byStatus: operationsByStatus,
      },
      commissionsByCurrency,
      financesByCurrency,
      agentActivity,
    },
    200,
    corsHeaders
  );
}

