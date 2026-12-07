import { api } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { esc, formatDate, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';
import { openClientModal } from '../clients/index.js';

let calView = 'month'; // month | week | day
let currentDate = new Date();

function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function renderCalendar(container, listOnly = false) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>${listOnly ? 'Visitas' : 'Calendario y agenda'}</h1>
        <p>${listOnly ? 'Listado y estado de visitas programadas' : 'Organización mensual, semanal y diaria de visitas y eventos'}</p>
      </div>
      <div class="flex gap-2">
        ${
          !listOnly
            ? `
              <button class="btn ${calView === 'month' ? 'btn-primary' : 'btn-secondary'} btn-sm" data-cal-view="month">Mensual</button>
              <button class="btn ${calView === 'week' ? 'btn-primary' : 'btn-secondary'} btn-sm" data-cal-view="week">Semanal</button>
              <button class="btn ${calView === 'day' ? 'btn-primary' : 'btn-secondary'} btn-sm" data-cal-view="day">Diaria</button>
            `
            : ''
        }
        ${can('visits:write') ? `<button class="btn btn-primary" id="btn-new-visit">${icons.plus} Nueva visita / evento</button>` : ''}
      </div>
    </div>

    ${
      !listOnly
        ? `
          <div class="toolbar justify-between">
            <div class="flex items-center gap-2">
              <button class="btn btn-secondary btn-sm" id="cal-prev">← Anterior</button>
              <button class="btn btn-secondary btn-sm" id="cal-today">Hoy</button>
              <button class="btn btn-secondary btn-sm" id="cal-next">Siguiente →</button>
            </div>
            <div class="font-semibold" id="cal-label"></div>
          </div>
        `
        : ''
    }
    <div id="calendar-body"></div>
  `;

  container.querySelectorAll('[data-cal-view]').forEach((b) =>
    b.addEventListener('click', () => {
      calView = b.dataset.calView;
      renderCalendar(container, false);
    })
  );

  container.querySelector('#cal-prev')?.addEventListener('click', () => {
    if (calView === 'month') currentDate.setMonth(currentDate.getMonth() - 1);
    else if (calView === 'week') currentDate.setDate(currentDate.getDate() - 7);
    else currentDate.setDate(currentDate.getDate() - 1);
    loadCalendarData(container, false);
  });
  container.querySelector('#cal-next')?.addEventListener('click', () => {
    if (calView === 'month') currentDate.setMonth(currentDate.getMonth() + 1);
    else if (calView === 'week') currentDate.setDate(currentDate.getDate() + 7);
    else currentDate.setDate(currentDate.getDate() + 1);
    loadCalendarData(container, false);
  });
  container.querySelector('#cal-today')?.addEventListener('click', () => {
    currentDate = new Date();
    loadCalendarData(container, false);
  });
  container.querySelector('#btn-new-visit')?.addEventListener('click', () =>
    openVisitModal(null, () => loadCalendarData(container, listOnly))
  );

  await loadCalendarData(container, listOnly);
}

async function loadCalendarData(container, listOnly) {
  const body = container.querySelector('#calendar-body');
  const [{ items }, propsRes, clientsRes, usersRes] = await Promise.all([
    api.get('/api/visits'),
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/users').catch(() => ({ items: [] })),
  ]);

  const propMap = new Map((propsRes.items || []).map((p) => [p.id, p]));
  const clientMap = new Map((clientsRes.items || []).map((c) => [c.id, c]));
  const userMap = new Map((usersRes.items || []).map((u) => [u.id, u]));

  if (listOnly) {
    if (!items.length) {
      body.innerHTML = emptyState({
        title: 'Sin visitas registradas',
        description: 'Programá visitas asociando propiedad, cliente y agente responsable.',
      });
      return;
    }
    body.innerHTML = `
      <div class="card table-wrap desktop-only">
        <table class="table">
          <thead>
            <tr>
              <th>Fecha y hora</th>
              <th>Evento / Visita</th>
              <th>Propiedad</th>
              <th>Cliente</th>
              <th>Responsable</th>
              <th>Estado</th>
              <th style="text-align:right;">Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (v) => `
                  <tr>
                    <td class="font-mono text-sm" style="white-space:nowrap;">${formatDate(v.date)} · ${esc(v.startTime)}${v.endTime ? ` - ${esc(v.endTime)}` : ''}</td>
                    <td class="font-semibold">${esc(v.title)}</td>
                    <td>${esc(propMap.get(v.propertyId)?.code || '—')}</td>
                    <td>${esc(clientMap.get(v.clientId)?.fullName || '—')}</td>
                    <td class="text-sm text-muted">${esc(userMap.get(v.agentId)?.fullName || '—')}</td>
                    <td>${statusBadge(v.status, LABELS.visitStatus)}</td>
                    <td style="text-align:right; white-space:nowrap;">
                      ${can('visits:write') ? `<button class="btn btn-ghost btn-icon" data-edit-vis="${esc(v.id)}">${icons.edit}</button>` : ''}
                      ${can('visits:delete') ? `<button class="btn btn-ghost btn-icon" data-del-vis="${esc(v.id)}">${icons.trash}</button>` : ''}
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="visit-card-list mobile-only">
        ${items
          .map((v) => {
            const prop = propMap.get(v.propertyId);
            const cli = clientMap.get(v.clientId);
            const ag = userMap.get(v.agentId);
            return `
              <article class="visit-card">
                <div class="visit-card-top">
                  <span class="visit-datetime-pill">${formatDate(v.date)} · ${esc(v.startTime)}${v.endTime ? `–${esc(v.endTime)}` : ''} hs</span>
                  ${statusBadge(v.status, LABELS.visitStatus)}
                </div>
                <div class="font-semibold" style="font-size:14.5px;">${esc(v.title)}</div>
                <div class="visit-card-meta">
                  <div><span class="text-xs text-muted">Propiedad</span><div class="truncate font-medium">${esc(prop ? `${prop.code} · ${prop.title}` : '—')}</div></div>
                  <div><span class="text-xs text-muted">Cliente</span><div class="truncate font-medium">${esc(cli?.fullName || '—')}</div></div>
                  <div><span class="text-xs text-muted">Responsable</span><div class="truncate">${esc(ag?.fullName || '—')}</div></div>
                  <div><span class="text-xs text-muted">Tipo</span><div>${esc(LABELS.eventType[v.eventType] || v.eventType)}</div></div>
                </div>
                ${v.notes ? `<p class="text-xs text-muted">${esc(v.notes)}</p>` : ''}
                <div class="visit-card-actions">
                  ${can('visits:write') ? `<button class="btn btn-secondary btn-sm" data-edit-vis="${esc(v.id)}">${icons.edit} Editar</button>` : ''}
                  ${can('visits:delete') ? `<button class="btn btn-danger btn-sm" data-del-vis="${esc(v.id)}">${icons.trash} Eliminar</button>` : ''}
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  } else {
    const labelEl = container.querySelector('#cal-label');
    const todayStr = isoDate(new Date());

    if (calView === 'month') {
      const year = currentDate.getFullYear();
      const month = currentDate.getMonth();
      labelEl.textContent = currentDate.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
      const firstDay = new Date(year, month, 1);
      const startDow = (firstDay.getDay() + 6) % 7; // Lunes = 0
      const startDate = new Date(year, month, 1 - startDow);

      const cells = [];
      for (let i = 0; i < 42; i++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        const key = isoDate(d);
        const dayEvents = items.filter((v) => v.date === key);
        cells.push(`
          <div class="calendar-cell ${d.getMonth() !== month ? 'other-month' : ''} ${key === todayStr ? 'today' : ''}">
            <span class="calendar-day-num">${d.getDate()}</span>
            ${dayEvents
              .map(
                (ev) => `
                  <div class="calendar-event ${esc(ev.status)}" data-edit-vis="${esc(ev.id)}" title="${esc(ev.startTime)} ${esc(ev.title)}">
                    ${esc(ev.startTime)} ${esc(ev.title)}
                  </div>
                `
              )
              .join('')}
          </div>
        `);
      }
      body.innerHTML = `
        <div class="calendar-grid">
          ${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => `<div class="calendar-dow">${d}</div>`).join('')}
          ${cells.join('')}
        </div>
      `;
    } else if (calView === 'week') {
      const dow = (currentDate.getDay() + 6) % 7;
      const monday = new Date(currentDate);
      monday.setDate(currentDate.getDate() - dow);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      labelEl.textContent = `Semana del ${formatDate(isoDate(monday))} al ${formatDate(isoDate(sunday))}`;

      const cols = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const key = isoDate(d);
        const dayEvents = items.filter((v) => v.date === key);
        cols.push(`
          <div class="calendar-cell ${key === todayStr ? 'today' : ''}" style="min-height:240px;">
            <span class="calendar-day-num">${d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' })}</span>
            ${dayEvents
              .map(
                (ev) => `<div class="calendar-event ${esc(ev.status)}" data-edit-vis="${esc(ev.id)}">${esc(ev.startTime)} ${esc(ev.title)}</div>`
              )
              .join('')}
          </div>
        `);
      }
      body.innerHTML = `<div class="calendar-grid">${cols.join('')}</div>`;
    } else {
      const key = isoDate(currentDate);
      labelEl.textContent = currentDate.toLocaleDateString('es-AR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      const dayEvents = items.filter((v) => v.date === key);
      body.innerHTML = `
        <div class="card card-body">
          ${
            dayEvents.length
              ? dayEvents
                  .map(
                    (ev) => `
                      <div class="flex justify-between items-center" style="padding:12px 0; border-bottom:1px solid var(--color-gray-border);">
                        <div>
                          <div class="font-semibold">${esc(ev.startTime)} - ${esc(ev.endTime)} · ${esc(ev.title)}</div>
                          <div class="text-xs text-muted">Propiedad: ${esc(propMap.get(ev.propertyId)?.code || '—')} · Cliente: ${esc(clientMap.get(ev.clientId)?.fullName || '—')}</div>
                        </div>
                        <div class="flex gap-2 items-center">
                          ${statusBadge(ev.status, LABELS.visitStatus)}
                          <button class="btn btn-secondary btn-sm" data-edit-vis="${esc(ev.id)}">Editar</button>
                        </div>
                      </div>
                    `
                  )
                  .join('')
              : `<p class="text-sm text-muted">No hay visitas ni eventos programados para este día.</p>`
          }
        </div>
      `;
    }
  }

  body.querySelectorAll('[data-edit-vis]').forEach((el) =>
    el.addEventListener('click', () => {
      const visit = items.find((v) => v.id === el.dataset.editVis);
      openVisitModal(visit, () => loadCalendarData(container, listOnly));
    })
  );
  body.querySelectorAll('[data-del-vis]').forEach((el) =>
    el.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar visita',
        message: '¿Confirmás eliminar este evento del calendario?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/visits/${el.dataset.delVis}`);
      showToast('Evento eliminado');
      await loadCalendarData(container, listOnly);
    })
  );
}

async function openVisitModal(existing, onSaved) {
  const [propsRes, clientsRes, usersRes] = await Promise.all([
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/users').catch(() => ({ items: [] })),
  ]);
  const v = existing || { date: isoDate(currentDate), startTime: '10:00', endTime: '11:00', status: 'programada', eventType: 'visita' };

  openModal({
    title: existing ? 'Editar visita / evento' : 'Nueva visita / evento',
    bodyHtml: `
      <form id="visit-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Título *</label>
            <input class="form-input" name="title" required value="${esc(v.title || '')}" placeholder="Ej. Visita con comprador a PROP-0001" />
          </div>
          <div class="form-group">
            <label class="form-label">Tipo</label>
            <select class="form-select" name="eventType">
              ${Object.entries(LABELS.eventType).map(([k, l]) => `<option value="${k}" ${v.eventType === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Estado</label>
            <select class="form-select" name="status">
              ${Object.entries(LABELS.visitStatus).map(([k, l]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Fecha *</label>
            <input class="form-input" name="date" type="date" required value="${esc(v.date || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Hora inicio *</label>
            <input class="form-input" name="startTime" type="time" required value="${esc(v.startTime || '10:00')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Hora fin</label>
            <input class="form-input" name="endTime" type="time" value="${esc(v.endTime || '11:00')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Responsable</label>
            <select class="form-select" name="agentId">
              ${(usersRes.items || []).map((u) => `<option value="${esc(u.id)}" ${(v.agentId || store.user?.id) === u.id ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Propiedad asociada</label>
            <select class="form-select" name="propertyId">
              <option value="">Ninguna</option>
              ${(propsRes.items || []).map((p) => `<option value="${esc(p.id)}" ${v.propertyId === p.id ? 'selected' : ''}>${esc(p.code)} — ${esc(p.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Cliente asociado</label>
            <div class="inline-field-action">
              <select class="form-select" name="clientId" id="visit-client-select">
                <option value="">Ninguno</option>
                ${(clientsRes.items || []).map((c) => `<option value="${esc(c.id)}" ${v.clientId === c.id ? 'selected' : ''}>${esc(c.fullName)}</option>`).join('')}
              </select>
              ${
                can('clients:write')
                  ? `<button type="button" class="btn btn-secondary" id="btn-visit-new-client" title="Crear nuevo cliente">${icons.plus} Nuevo</button>`
                  : ''
              }
            </div>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Observaciones</label>
            <textarea class="form-textarea" name="notes">${esc(v.notes || '')}</textarea>
          </div>
        </div>
        <div id="vis-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="visit-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Programar'}</button>
    `,
    onMount: (overlay, close) => {
      const clientSelect = overlay.querySelector('#visit-client-select');
      overlay.querySelector('#btn-visit-new-client')?.addEventListener('click', () => {
        openClientModal(
          null,
          (created) => {
            if (!created || !clientSelect) return;
            const opt = document.createElement('option');
            opt.value = created.id;
            opt.textContent = created.fullName;
            opt.selected = true;
            clientSelect.appendChild(opt);
          },
          { defaultRoles: ['comprador'] }
        );
      });

      overlay.querySelector('#visit-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          title: fd.get('title'),
          eventType: fd.get('eventType'),
          status: fd.get('status'),
          date: fd.get('date'),
          startTime: fd.get('startTime'),
          endTime: fd.get('endTime'),
          agentId: fd.get('agentId'),
          propertyId: fd.get('propertyId') || null,
          clientId: fd.get('clientId') || null,
          notes: fd.get('notes'),
          expectedVersion: existing?.version,
        };
        try {
          if (existing) await api.put(`/api/visits/${existing.id}`, payload);
          else await api.post('/api/visits', payload);
          showToast(existing ? 'Evento actualizado' : 'Evento programado');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#vis-err').textContent = err.message;
        }
      });
    },
  });
}

