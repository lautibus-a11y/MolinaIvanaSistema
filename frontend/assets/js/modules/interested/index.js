import { api } from '../../core/api.js';
import { can } from '../../core/store.js';
import { esc, formatDate, formatDateTime, formatMoney, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';

export async function renderInterested(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Interesados</h1>
        <p>Personas en búsqueda de propiedades, presupuesto y seguimientos</p>
      </div>
      ${can('interested:write') ? `<button class="btn btn-primary" id="btn-new-int">${icons.plus} Nuevo interesado</button>` : ''}
    </div>

    <div class="toolbar">
      <div class="search-box">
        ${icons.search}
        <input class="form-input" id="int-search" placeholder="Buscar por nombre, ubicación o teléfono..." />
      </div>
      <select class="form-select" id="int-status">
        <option value="">Todos los estados</option>
        <option value="activo">Activo</option>
        <option value="en_seguimiento">En seguimiento</option>
        <option value="pausado">Pausado</option>
        <option value="convertido">Convertido</option>
        <option value="descartado">Descartado</option>
      </select>
    </div>

    <div id="interested-list"></div>
  `;

  const reload = () => loadInterested(container);
  container.querySelector('#int-search').addEventListener('input', () => reload());
  container.querySelector('#int-status').addEventListener('change', () => reload());
  container.querySelector('#btn-new-int')?.addEventListener('click', () => openInterestedModal(null, reload));
  await reload();
}

async function loadInterested(container) {
  const root = container.querySelector('#interested-list');
  const q = container.querySelector('#int-search').value;
  const status = container.querySelector('#int-status').value;
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status) params.set('status', status);

  const [{ items }, propsRes] = await Promise.all([
    api.get(`/api/interested?${params.toString()}`),
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
  ]);
  const propMap = new Map((propsRes.items || []).map((p) => [p.id, p]));

  if (!items.length) {
    root.innerHTML = emptyState({
      title: 'Sin interesados registrados',
      description: 'Registrá búsquedas activas para asociar propiedades y programar seguimientos.',
    });
    return;
  }

  root.innerHTML = `
    <div class="card table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Interesado</th>
            <th>Operación y presupuesto</th>
            <th>Ubicación buscada</th>
            <th>Propiedades</th>
            <th>Seguimiento</th>
            <th>Estado</th>
            <th style="text-align:right;">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map(
              (i) => `
                <tr>
                  <td>
                    <div class="font-semibold">${esc(i.fullName)}</div>
                    <div class="text-xs text-muted">${esc(i.phone || i.email || '—')}</div>
                  </td>
                  <td>
                    <div>${esc(LABELS.operationType[i.operationType] || i.operationType)}</div>
                    <div class="text-xs text-muted">${i.budgetMax ? `Hasta ${formatMoney(i.budgetMax, i.currency)}` : 'Sin definir'}</div>
                  </td>
                  <td class="text-sm">${esc(i.desiredLocation || '—')}</td>
                  <td>
                    <div class="flex gap-2" style="flex-wrap:wrap;">
                      ${
                        (i.propertyIds || []).length
                          ? i.propertyIds
                              .map((pid) => {
                                const p = propMap.get(pid);
                                return `<a href="#/properties/${esc(pid)}" class="badge badge-neutral font-mono">${esc(p ? p.code : pid)}</a>`;
                              })
                              .join('')
                          : '<span class="text-xs text-muted">—</span>'
                      }
                    </div>
                  </td>
                  <td class="text-sm">${formatDate(i.nextFollowUp)}</td>
                  <td>${statusBadge(i.status)}</td>
                  <td style="text-align:right; white-space:nowrap;">
                    <button class="btn btn-secondary btn-sm" data-log-int="${esc(i.id)}">Seguimiento</button>
                    ${can('interested:write') ? `<button class="btn btn-ghost btn-icon" data-edit-int="${esc(i.id)}">${icons.edit}</button>` : ''}
                    ${can('interested:delete') ? `<button class="btn btn-ghost btn-icon" data-del-int="${esc(i.id)}">${icons.trash}</button>` : ''}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  root.querySelectorAll('[data-log-int]').forEach((b) =>
    b.addEventListener('click', () => openContactHistoryModal(b.dataset.logInt, () => loadInterested(container)))
  );
  root.querySelectorAll('[data-edit-int]').forEach((b) =>
    b.addEventListener('click', async () => {
      const { item } = await api.get(`/api/interested/${b.dataset.editInt}`);
      openInterestedModal(item, () => loadInterested(container));
    })
  );
  root.querySelectorAll('[data-del-int]').forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar interesado',
        message: '¿Confirmás eliminar este interesado y su historial de seguimiento?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/interested/${b.dataset.delInt}`);
      showToast('Interesado eliminado');
      await loadInterested(container);
    })
  );
}

async function openContactHistoryModal(id, onUpdated) {
  const { item } = await api.get(`/api/interested/${id}`);
  openModal({
    title: `Seguimiento — ${item.fullName}`,
    size: 'modal-lg',
    bodyHtml: `
      ${
        can('interested:write')
          ? `
            <form id="contact-form" class="card card-body mb-4" style="background:#FAFAFA;">
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label">Canal de contacto</label>
                  <select class="form-select" name="channel">
                    <option value="whatsapp">WhatsApp</option>
                    <option value="telefono">Teléfono</option>
                    <option value="email">Correo electrónico</option>
                    <option value="presencial">Presencial</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Próximo seguimiento</label>
                  <input class="form-input" type="date" name="nextFollowUp" value="${esc(item.nextFollowUp || '')}" />
                </div>
                <div class="form-group span-2">
                  <label class="form-label">Resumen del contacto *</label>
                  <textarea class="form-textarea" name="summary" required placeholder="Ej. Se enviaron 3 opciones en Palermo, le interesó PROP-0002"></textarea>
                </div>
              </div>
              <div class="mt-2" style="text-align:right;">
                <button type="submit" class="btn btn-primary btn-sm">Registrar contacto</button>
              </div>
            </form>
          `
          : ''
      }
      <div class="form-section-title">Historial de contacto (${(item.contactHistory || []).length})</div>
      ${
        (item.contactHistory || []).length
          ? item.contactHistory
              .map(
                (h) => `
                  <div style="padding:10px 0; border-bottom:1px solid var(--color-gray-border);">
                    <div class="flex justify-between">
                      <span class="badge badge-neutral">${esc(h.channel)}</span>
                      <span class="text-xs text-muted">${formatDateTime(h.date)} · ${esc(h.userName || '')}</span>
                    </div>
                    <p class="text-sm mt-2">${esc(h.summary)}</p>
                  </div>
                `
              )
              .join('')
          : `<p class="text-sm text-muted">Sin contactos registrados todavía.</p>`
      }
    `,
    onMount: (overlay, close) => {
      overlay.querySelector('#contact-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await api.post(`/api/interested/${id}/contacts`, {
          channel: fd.get('channel'),
          nextFollowUp: fd.get('nextFollowUp'),
          summary: fd.get('summary'),
        });
        showToast('Seguimiento registrado');
        close();
        await onUpdated();
      });
    },
  });
}

async function openInterestedModal(existing, onSaved) {
  const propsRes = await api.get('/api/properties?pageSize=100').catch(() => ({ items: [] }));
  const props = propsRes.items || [];
  const i = existing || { propertyIds: [] };

  openModal({
    title: existing ? 'Editar interesado' : 'Nuevo interesado',
    size: 'modal-lg',
    bodyHtml: `
      <form id="int-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Nombre completo *</label>
            <input class="form-input" name="fullName" required value="${esc(i.fullName || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Teléfono / WhatsApp</label>
            <input class="form-input" name="phone" value="${esc(i.phone || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Correo electrónico</label>
            <input class="form-input" name="email" type="email" value="${esc(i.email || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Operación buscada</label>
            <select class="form-select" name="operationType">
              ${Object.entries(LABELS.operationType)
                .map(([k, v]) => `<option value="${k}" ${(i.operationType || 'venta') === k ? 'selected' : ''}>${esc(v)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Estado</label>
            <select class="form-select" name="status">
              ${['activo', 'en_seguimiento', 'pausado', 'convertido', 'descartado']
                .map((s) => `<option value="${s}" ${(i.status || 'activo') === s ? 'selected' : ''}>${s.replace('_', ' ')}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Presupuesto máximo</label>
            <input class="form-input" name="budgetMax" type="number" min="0" value="${i.budgetMax ?? ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Moneda</label>
            <select class="form-select" name="currency">
              ${['USD', 'ARS', 'EUR'].map((c) => `<option value="${c}" ${(i.currency || 'USD') === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Ubicación deseada</label>
            <input class="form-input" name="desiredLocation" value="${esc(i.desiredLocation || '')}" placeholder="Ej. Belgrano, Núñez" />
          </div>
          <div class="form-group">
            <label class="form-label">Próximo seguimiento</label>
            <input class="form-input" name="nextFollowUp" type="date" value="${esc(i.nextFollowUp || '')}" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Características buscadas</label>
            <input class="form-input" name="desiredFeatures" value="${esc(i.desiredFeatures || '')}" placeholder="Ej. 3 ambientes, cochera, luminoso" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Propiedades de interés</label>
            <div class="checkbox-group" style="max-height:130px; overflow-y:auto;">
              ${
                props.length
                  ? props
                      .map(
                        (p) => `
                          <label class="checkbox-chip">
                            <input type="checkbox" name="propertyIds" value="${esc(p.id)}" ${(i.propertyIds || []).includes(p.id) ? 'checked' : ''} />
                            ${esc(p.code)} — ${esc(p.title.slice(0, 32))}
                          </label>
                        `
                      )
                      .join('')
                  : `<span class="text-xs text-muted">No hay propiedades cargadas aún.</span>`
              }
            </div>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Observaciones</label>
            <textarea class="form-textarea" name="notes">${esc(i.notes || '')}</textarea>
          </div>
        </div>
        <div id="int-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="int-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Registrar interesado'}</button>
    `,
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#int-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const propertyIds = Array.from(form.querySelectorAll('input[name="propertyIds"]:checked')).map((el) => el.value);
        const payload = {
          fullName: fd.get('fullName'),
          phone: fd.get('phone'),
          email: fd.get('email'),
          operationType: fd.get('operationType'),
          status: fd.get('status'),
          budgetMax: fd.get('budgetMax') !== '' ? Number(fd.get('budgetMax')) : null,
          currency: fd.get('currency'),
          desiredLocation: fd.get('desiredLocation'),
          nextFollowUp: fd.get('nextFollowUp') || null,
          desiredFeatures: fd.get('desiredFeatures'),
          propertyIds,
          notes: fd.get('notes'),
          expectedVersion: existing?.version,
        };
        try {
          if (existing) await api.put(`/api/interested/${existing.id}`, payload);
          else await api.post('/api/interested', payload);
          showToast(existing ? 'Interesado actualizado' : 'Interesado registrado');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#int-err').textContent = err.message;
        }
      });
    },
  });
}

