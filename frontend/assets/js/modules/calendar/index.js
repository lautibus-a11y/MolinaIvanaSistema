import { api, getApiUrl } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { buildWhatsAppUrl, esc, formatDate, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';
import { mountSearchableSelect } from '../../components/searchable-select.js';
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
    const todayStr = isoDate(new Date());
    const todayCount = items.filter((v) => v.date === todayStr && v.status === 'programada').length;
    const upcomingCount = items.filter((v) => v.date >= todayStr && v.status === 'programada').length;
    const doneCount = items.filter((v) => v.status === 'realizada').length;

    body.innerHTML = `
      <div class="kpi-grid" style="margin-bottom:16px;">
        <div class="kpi-card dark"><span class="kpi-label">Visitas hoy</span><span class="kpi-value">${todayCount}</span></div>
        <div class="kpi-card"><span class="kpi-label">Próximas</span><span class="kpi-value">${upcomingCount}</span></div>
        <div class="kpi-card"><span class="kpi-label">Realizadas</span><span class="kpi-value">${doneCount}</span></div>
        <div class="kpi-card"><span class="kpi-label">Total agenda</span><span class="kpi-value">${items.length}</span></div>
      </div>

      <div class="toolbar">
        <div class="search-box">
          ${icons.search}
          <input class="form-input" id="vis-search" placeholder="Buscar por título, propiedad o cliente..." />
        </div>
        <select class="form-select" id="vis-status-filter">
          <option value="">Todos los estados</option>
          ${Object.entries(LABELS.visitStatus).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}
        </select>
      </div>

      <div id="visits-cards-root"></div>
    `;

    const renderCards = () => {
      const q = (body.querySelector('#vis-search').value || '').trim().toLowerCase();
      const st = body.querySelector('#vis-status-filter').value;
      const filtered = items.filter((v) => {
        if (st && v.status !== st) return false;
        if (!q) return true;
        const prop = propMap.get(v.propertyId);
        const cli = clientMap.get(v.clientId);
        return (
          (v.title || '').toLowerCase().includes(q) ||
          (prop?.title || '').toLowerCase().includes(q) ||
          (prop?.code || '').toLowerCase().includes(q) ||
          (cli?.fullName || '').toLowerCase().includes(q)
        );
      });

      const cardsRoot = body.querySelector('#visits-cards-root');
      if (!filtered.length) {
        cardsRoot.innerHTML = emptyState({
          title: 'Sin visitas para mostrar',
          description: 'Programá visitas asociando propiedad, cliente y agente responsable.',
        });
        return;
      }

      cardsRoot.innerHTML = `
        <div class="visit-card-list">
          ${filtered
            .map((v) => {
              const prop = propMap.get(v.propertyId);
              const cli = clientMap.get(v.clientId);
              const ag = userMap.get(v.agentId);
              const thumbUrl =
                prop?.primaryPhotoId ? getApiUrl(`/api/properties/${prop.id}/media/${prop.primaryPhotoId}`) : null;
              const waUrl = cli
                ? buildWhatsAppUrl(
                    cli.whatsapp || cli.phone,
                    `Hola ${cli.fullName}, te confirmamos la visita "${v.title}" el ${formatDate(v.date)} a las ${v.startTime} hs.`
                  )
                : null;

              return `
                <article class="visit-rich-card status-${esc(v.status)}">
                  <div class="visit-rich-main" style="display:flex; gap:14px; align-items:flex-start; flex:1; min-width:0;">
                    ${
                      prop
                        ? `<a href="#/properties/${esc(prop.id)}" class="visit-thumb" title="Ver propiedad ${esc(prop.code)}">${
                            thumbUrl ? `<img src="${esc(thumbUrl)}" alt="${esc(prop.title)}" loading="lazy" />` : icons.image
                          }</a>`
                        : `<div class="visit-thumb">${icons.calendar}</div>`
                    }
                    <div class="visit-rich-body">
                      <div class="visit-card-top">
                        <span class="visit-datetime-pill">${formatDate(v.date)} · ${esc(v.startTime)}${v.endTime ? `–${esc(v.endTime)}` : ''} hs</span>
                        <span class="badge badge-neutral">${esc(LABELS.eventType[v.eventType] || v.eventType)}</span>
                      </div>
                      <div class="font-semibold" style="font-size:15px;">${esc(v.title)}</div>
                      <div class="text-sm text-secondary truncate">
                        ${prop ? `<a href="#/properties/${esc(prop.id)}" class="font-medium">${esc(prop.code)} — ${esc(prop.title)}</a>` : '<span class="text-muted">Sin propiedad asignada</span>'}
                      </div>
                      <div class="flex items-center gap-3 text-xs text-muted" style="flex-wrap:wrap;">
                        <span>Cliente: <strong class="text-secondary">${esc(cli?.fullName || '—')}</strong></span>
                        <span>Agente: <strong class="text-secondary">${esc(ag?.fullName || '—')}</strong></span>
                      </div>
                      ${v.notes ? `<p class="text-xs text-muted">${esc(v.notes)}</p>` : ''}
                    </div>
                  </div>

                  <div class="visit-rich-controls">
                    ${
                      can('visits:write')
                        ? `
                          <select class="form-select" data-quick-vis-status="${esc(v.id)}" style="height:34px; font-size:12.5px; width:auto; padding:0 10px;">
                            ${Object.entries(LABELS.visitStatus)
                              .map(([k, l]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${esc(l)}</option>`)
                              .join('')}
                          </select>
                        `
                        : statusBadge(v.status, LABELS.visitStatus)
                    }
                    ${
                      waUrl
                        ? `<a class="btn btn-whatsapp btn-icon" href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer" title="Confirmar por WhatsApp">${icons.whatsapp}</a>`
                        : ''
                    }
                    ${can('visits:write') ? `<button class="btn btn-secondary btn-icon" data-edit-vis="${esc(v.id)}" title="Editar">${icons.edit}</button>` : ''}
                    ${can('visits:delete') ? `<button class="btn btn-danger btn-icon" data-del-vis="${esc(v.id)}" title="Eliminar">${icons.trash}</button>` : ''}
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;

      cardsRoot.querySelectorAll('[data-quick-vis-status]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          const visit = items.find((x) => x.id === sel.dataset.quickVisStatus);
          await api.put(`/api/visits/${visit.id}`, { status: sel.value, expectedVersion: visit.version });
          showToast('Estado de visita actualizado');
          await loadCalendarData(container, true);
        });
      });
      cardsRoot.querySelectorAll('[data-edit-vis]').forEach((el) =>
        el.addEventListener('click', () => {
          const visit = items.find((v) => v.id === el.dataset.editVis);
          openVisitModal(visit, () => loadCalendarData(container, true));
        })
      );
      cardsRoot.querySelectorAll('[data-del-vis]').forEach((el) =>
        el.addEventListener('click', async () => {
          const ok = await confirmAction({
            title: 'Eliminar visita',
            message: '¿Confirmás eliminar esta visita?',
            confirmLabel: 'Eliminar',
          });
          if (!ok) return;
          await api.delete(`/api/visits/${el.dataset.delVis}`);
          showToast('Visita eliminada');
          await loadCalendarData(container, true);
        })
      );
    };

    body.querySelector('#vis-search').addEventListener('input', renderCards);
    body.querySelector('#vis-status-filter').addEventListener('change', renderCards);
    renderCards();
    return;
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
          <div class="form-group span-2">
            <label class="form-label">Propiedad asociada</label>
            <div id="visit-prop-combo"></div>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Cliente asociado</label>
            <div class="inline-field-action">
              <div id="visit-client-combo" class="combo-host"></div>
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
      const propItems = (propsRes.items || []).map((p) => ({
        id: p.id,
        label: `${p.code} — ${p.title}`,
        sub: `${p.city || ''} · ${LABELS.propertyStatus[p.status] || p.status}`,
        searchText: `${p.address || ''} ${p.city || ''}`,
        thumbUrl: p.primaryPhotoId ? getApiUrl(`/api/properties/${p.id}/media/${p.primaryPhotoId}`) : null,
      }));
      mountSearchableSelect(overlay.querySelector('#visit-prop-combo'), {
        name: 'propertyId',
        items: propItems,
        value: v.propertyId || '',
        placeholder: 'Buscar propiedad por código, título o localidad...',
        showThumbnail: true,
      });

      const clientItems = (clientsRes.items || []).map((c) => ({
        id: c.id,
        label: c.fullName,
        sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
        searchText: `${c.email || ''} ${c.phone || ''} ${c.whatsapp || ''}`,
      }));
      const clientCombo = mountSearchableSelect(overlay.querySelector('#visit-client-combo'), {
        name: 'clientId',
        items: clientItems,
        value: v.clientId || '',
        placeholder: 'Escribí para buscar cliente por nombre, DNI o teléfono...',
      });

      overlay.querySelector('#btn-visit-new-client')?.addEventListener('click', () => {
        openClientModal(
          null,
          (created) => {
            if (!created) return;
            clientCombo.addItem(
              {
                id: created.id,
                label: created.fullName,
                sub: [created.dni ? `DNI ${created.dni}` : '', created.whatsapp || created.phone || ''].filter(Boolean).join(' · '),
              },
              true
            );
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

