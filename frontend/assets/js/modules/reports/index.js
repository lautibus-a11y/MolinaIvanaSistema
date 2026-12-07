import { api } from '../../core/api.js';
import { esc, formatMoney, LABELS } from '../../utils/format.js';

export async function renderReports(container) {
  container.innerHTML = `<div class="skeleton" style="height:280px;"></div>`;
  const data = await api.get('/api/reports');

  const maxStatus = Math.max(1, ...Object.values(data.propertiesByStatus || {}));
  const maxType = Math.max(1, ...Object.values(data.propertiesByType || {}));

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Reportes</h1>
        <p>Análisis real basado en cartera, operaciones, finanzas y actividad de agentes</p>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card dark">
        <span class="kpi-label">Operaciones totales</span>
        <span class="kpi-value">${data.operationsSummary.total}</span>
        <span class="kpi-sub">${data.operationsSummary.completed} concretadas · ${data.operationsSummary.cancelled} canceladas</span>
      </div>
      ${Object.entries(data.commissionsByCurrency || {})
        .map(
          ([cur, val]) => `
            <div class="kpi-card">
              <span class="kpi-label">Comisiones concretadas (${cur})</span>
              <span class="kpi-value">${formatMoney(val, cur)}</span>
              <span class="kpi-sub">Operaciones cerradas</span>
            </div>
          `
        )
        .join('')}
      ${Object.entries(data.financesByCurrency || {})
        .map(
          ([cur, f]) => `
            <div class="kpi-card">
              <span class="kpi-label">Resultado neto (${cur})</span>
              <span class="kpi-value">${formatMoney(f.balance, cur)}</span>
              <span class="kpi-sub">Ing: ${formatMoney(f.ingresos, cur)} · Egr: ${formatMoney(f.egresos, cur)}</span>
            </div>
          `
        )
        .join('')}
    </div>

    <div class="dashboard-grid mb-4">
      <div class="card">
        <div class="card-header"><h2 class="card-title">Propiedades por estado</h2></div>
        <div class="card-body">
          ${Object.entries(LABELS.propertyStatus)
            .map(([k, label]) => {
              const count = data.propertiesByStatus?.[k] || 0;
              return `
                <div class="bar-row">
                  <span class="bar-label">${esc(label)}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round((count / maxStatus) * 100)}%"></div></div>
                  <span class="bar-val">${count}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Propiedades por tipo</h2></div>
        <div class="card-body">
          ${Object.entries(data.propertiesByType || {}).length
            ? Object.entries(data.propertiesByType)
                .map(
                  ([k, count]) => `
                    <div class="bar-row">
                      <span class="bar-label">${esc(LABELS.propertyType[k] || k)}</span>
                      <div class="bar-track"><div class="bar-fill" style="width:${Math.round((count / maxType) * 100)}%"></div></div>
                      <span class="bar-val">${count}</span>
                    </div>
                  `
                )
                .join('')
            : `<p class="text-sm text-muted">Sin propiedades registradas.</p>`}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2 class="card-title">Actividad por agente</h2></div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Agente</th>
              <th>Rol</th>
              <th>Propiedades</th>
              <th>Operaciones activas</th>
              <th>Operaciones concretadas</th>
              <th>Visitas</th>
            </tr>
          </thead>
          <tbody>
            ${(data.agentActivity || [])
              .map(
                (a) => `
                  <tr>
                    <td class="font-semibold">${esc(a.fullName)}</td>
                    <td class="text-sm text-muted" style="text-transform:capitalize;">${esc(a.role)}</td>
                    <td>${a.properties}</td>
                    <td>${a.activeOperations}</td>
                    <td class="font-semibold">${a.completedOperations}</td>
                    <td>${a.visits}</td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

