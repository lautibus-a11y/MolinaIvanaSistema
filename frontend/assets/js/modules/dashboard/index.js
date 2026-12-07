import { api, getApiUrl } from '../../core/api.js';
import { esc, formatDate, formatMoney, LABELS } from '../../utils/format.js';
import { emptyState, statusBadge } from '../../components/ui.js';
import { icons } from '../../utils/icons.js';

export async function renderDashboard(container) {
  container.innerHTML = `<div class="kpi-grid">${Array.from({ length: 8 }).map(() => `<div class="skeleton" style="height:92px"></div>`).join('')}</div>`;

  const data = await api.get('/api/dashboard');
  const k = data.kpis;
  const maxStatus = Math.max(1, ...Object.values(data.propertiesByStatus || {}));

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Dashboard</h1>
        <p>Resumen operativo en tiempo real de la inmobiliaria</p>
      </div>
      <div class="flex gap-2">
        <a href="#/properties" class="btn btn-primary">${icons.properties} Ver propiedades</a>
        <a href="#/operations" class="btn btn-secondary">${icons.operations} Operaciones</a>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card dark">
        <span class="kpi-label">Total propiedades</span>
        <span class="kpi-value">${k.totalProperties}</span>
        <span class="kpi-sub">${k.availableProperties} disponibles</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Disponibles</span>
        <span class="kpi-value">${k.availableProperties}</span>
        <span class="kpi-sub">En cartera activa</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Reservadas</span>
        <span class="kpi-value">${k.reservedProperties}</span>
        <span class="kpi-sub">Con reserva vigente</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Vendidas / Alquiladas</span>
        <span class="kpi-value">${k.soldProperties + k.rentedProperties}</span>
        <span class="kpi-sub">${k.soldProperties} vend. · ${k.rentedProperties} alq.</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Clientes</span>
        <span class="kpi-value">${k.totalClients}</span>
        <span class="kpi-sub">Contactos registrados</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Interesados activos</span>
        <span class="kpi-value">${k.activeInterested}</span>
        <span class="kpi-sub">En búsqueda / seguimiento</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Operaciones en curso</span>
        <span class="kpi-value">${k.activeOperations}</span>
        <span class="kpi-sub">Negociaciones abiertas</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Próximas visitas</span>
        <span class="kpi-value">${k.upcomingVisitsCount}</span>
        <span class="kpi-sub">${k.pendingTasksCount} tareas pendientes</span>
      </div>
    </div>

    ${
      data.alerts.length
        ? `
          <div class="mb-4 flex" style="flex-direction:column; gap:8px;">
            ${data.alerts
              .map(
                (a) => `
                  <div class="alert-item ${esc(a.severity)}">
                    <div>
                      <div class="font-semibold">${esc(a.title)}</div>
                      <div class="text-sm text-muted">${esc(a.detail)}</div>
                    </div>
                    <a href="${esc(a.link)}" class="btn btn-secondary btn-sm">Revisar</a>
                  </div>
                `
              )
              .join('')}
          </div>
        `
        : ''
    }

    <div class="dashboard-grid">
      <div class="flex" style="flex-direction:column; gap:20px;">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Últimas propiedades cargadas</h2>
            <a href="#/properties" class="btn btn-ghost btn-sm">Ver todas</a>
          </div>
          <div class="card-body">
            ${
              data.recentProperties.length
                ? `
                  <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:10px;">
                    ${data.recentProperties
                      .map((p) => {
                        const imgUrl = p.primaryPhotoId ? getApiUrl(`/api/properties/${p.id}/media/${p.primaryPhotoId}`) : null;
                        return `
                          <a href="#/properties/${esc(p.id)}" class="property-card" style="box-shadow:none;">
                            <div class="property-card-media" style="aspect-ratio:16/9;">
                              ${
                                imgUrl
                                  ? `<img src="${esc(imgUrl)}" alt="${esc(p.title)}" loading="lazy" />`
                                  : `<div class="property-placeholder">${icons.image}<span>Sin fotografía</span></div>`
                              }
                              <div class="property-card-badges">
                                <span class="property-code-tag">${esc(p.code)}</span>
                                ${statusBadge(p.status, LABELS.propertyStatus)}
                              </div>
                            </div>
                            <div class="property-card-body" style="padding:10px 12px;">
                              <div class="font-semibold text-sm truncate">${esc(p.title)}</div>
                              <div class="text-xs text-muted truncate">${esc(p.city)} · ${esc(LABELS.operationType[p.operationType] || p.operationType)}</div>
                              <div class="font-semibold" style="margin-top:4px;">${formatMoney(p.price, p.currency)}</div>
                            </div>
                          </a>
                        `;
                      })
                      .join('')}
                  </div>
                `
                : emptyState({
                    title: 'Sin propiedades cargadas',
                    description: 'Comenzá registrando tu primera propiedad en cartera.',
                    actionHtml: `<a href="#/properties" class="btn btn-primary btn-sm">Ir a Propiedades</a>`,
                  })
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Distribución de propiedades por estado</h2>
          </div>
          <div class="card-body">
            ${Object.keys(LABELS.propertyStatus)
              .map((st) => {
                const count = data.propertiesByStatus?.[st] || 0;
                const pct = Math.round((count / maxStatus) * 100);
                return `
                  <div class="bar-row">
                    <span class="bar-label">${esc(LABELS.propertyStatus[st])}</span>
                    <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
                    <span class="bar-val">${count}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="flex" style="flex-direction:column; gap:20px;">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Próximas visitas</h2>
            <a href="#/calendar" class="btn btn-ghost btn-sm">Calendario</a>
          </div>
          <div class="card-body" style="padding:12px 16px;">
            ${
              data.upcomingVisits.length
                ? data.upcomingVisits
                    .map(
                      (v) => `
                        <div class="flex items-center justify-between gap-2" style="padding:9px 0; border-bottom:1px solid var(--color-gray-border);">
                          <div style="min-width:0;">
                            <div class="font-medium truncate">${esc(v.title)}</div>
                            <div class="text-xs text-muted">${formatDate(v.date)} · ${esc(v.startTime)} hs</div>
                          </div>
                          ${statusBadge(v.status, LABELS.visitStatus)}
                        </div>
                      `
                    )
                    .join('')
                : `<p class="text-sm text-muted" style="padding:12px 0;">No hay visitas programadas próximamente.</p>`
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Tareas pendientes</h2>
            <a href="#/tasks" class="btn btn-ghost btn-sm">Ver tareas</a>
          </div>
          <div class="card-body" style="padding:12px 16px;">
            ${
              data.pendingTasks.length
                ? data.pendingTasks
                    .map(
                      (t) => `
                        <div class="flex items-center justify-between gap-2" style="padding:9px 0; border-bottom:1px solid var(--color-gray-border);">
                          <div style="min-width:0;">
                            <div class="font-medium truncate">${esc(t.title)}</div>
                            <div class="text-xs text-muted">Vence: ${formatDate(t.dueDate)}</div>
                          </div>
                          ${statusBadge(t.priority, LABELS.taskPriority)}
                        </div>
                      `
                    )
                    .join('')
                : `<p class="text-sm text-muted" style="padding:12px 0;">No tenés tareas pendientes.</p>`
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

