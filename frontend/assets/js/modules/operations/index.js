import { api, getApiUrl } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { esc, formatDate, formatDateTime, formatMoney, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';
import { mountSearchableSelect } from '../../components/searchable-select.js';

const STAGES = [
  'nuevo_contacto',
  'contactado',
  'visita_realizada',
  'oferta_presentada',
  'en_negociacion',
  'reservada',
  'concretada',
  'cancelada',
];

let viewMode = 'pipeline';

export async function renderOperations(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Operaciones</h1>
        <p>Seguimiento de negociaciones de compraventa y alquiler con historial de etapas</p>
      </div>
      <div class="flex gap-2">
        <button class="btn ${viewMode === 'pipeline' ? 'btn-primary' : 'btn-secondary'} btn-sm" id="view-pipeline">Pipeline</button>
        <button class="btn ${viewMode === 'list' ? 'btn-primary' : 'btn-secondary'} btn-sm" id="view-list">Lista</button>
        ${can('operations:write') ? `<button class="btn btn-primary" id="btn-new-op">${icons.plus} Nueva operación</button>` : ''}
      </div>
    </div>

    <div id="operations-content"></div>
  `;

  container.querySelector('#view-pipeline').addEventListener('click', () => {
    viewMode = 'pipeline';
    renderOperations(container);
  });
  container.querySelector('#view-list').addEventListener('click', () => {
    viewMode = 'list';
    renderOperations(container);
  });
  container.querySelector('#btn-new-op')?.addEventListener('click', () => openOperationModal(null, () => loadOperations(container)));

  await loadOperations(container);
}

async function loadOperations(container) {
  const root = container.querySelector('#operations-content');
  const [{ items }, propsRes, clientsRes] = await Promise.all([
    api.get('/api/operations'),
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
    api.get('/api/clients').catch(() => ({ items: [] })),
  ]);

  const propMap = new Map((propsRes.items || []).map((p) => [p.id, p]));
  const clientMap = new Map((clientsRes.items || []).map((c) => [c.id, c]));

  if (!items.length) {
    root.innerHTML = emptyState({
      title: 'Sin operaciones registradas',
      description: 'Iniciá una operación vinculando una propiedad disponible y un cliente interesado.',
    });
    return;
  }

  if (viewMode === 'pipeline') {
    root.innerHTML = `
      <div class="pipeline-board">
        ${STAGES.map((st) => {
          const colItems = items.filter((o) => o.status === st);
          return `
            <div class="pipeline-col">
              <div class="pipeline-col-header">
                <span>${esc(LABELS.operationStatus[st])}</span>
                <span class="badge badge-neutral">${colItems.length}</span>
              </div>
              ${colItems
                .map((o) => {
                  const p = propMap.get(o.propertyId);
                  const c = clientMap.get(o.clientId);
                  const thumbUrl = p?.primaryPhotoId
                    ? getApiUrl(`/api/properties/${p.id}/media/${p.primaryPhotoId}`)
                    : null;
                  return `
                    <div class="pipeline-card">
                      ${
                        p
                          ? `<a href="#/properties/${esc(p.id)}" class="pipeline-card-thumb" title="Ver ${esc(p.code)}">${
                              thumbUrl ? `<img src="${esc(thumbUrl)}" alt="${esc(p.title)}" loading="lazy" />` : icons.image
                            }</a>`
                          : ''
                      }
                      <div class="flex justify-between items-center">
                        <span class="font-mono text-xs font-semibold">${esc(o.code)}</span>
                        <span class="text-xs text-muted">${esc(LABELS.operationType[o.operationType])}</span>
                      </div>
                      <div class="font-semibold text-sm truncate" title="${esc(p?.title || '')}">${esc(p ? `${p.code} · ${p.title}` : o.propertyId)}</div>
                      <div class="text-xs text-muted truncate">Cliente: ${esc(c?.fullName || '—')}</div>
                      <div class="font-semibold text-sm">${formatMoney(o.agreedPrice, o.currency)}</div>
                      <div class="flex justify-between items-center mt-2">
                        <button class="btn btn-secondary btn-sm" data-detail-op="${esc(o.id)}">Detalle</button>
                        ${can('operations:write') ? `<button class="btn btn-ghost btn-sm" data-stage-op="${esc(o.id)}">Etapa</button>` : ''}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else {
    root.innerHTML = `
      <div class="card table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Propiedad</th>
              <th>Cliente</th>
              <th>Tipo</th>
              <th>Precio acordado</th>
              <th>Comisión</th>
              <th>Estado</th>
              <th style="text-align:right;">Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map((o) => {
                const p = propMap.get(o.propertyId);
                const c = clientMap.get(o.clientId);
                const thumbUrl = p?.primaryPhotoId
                  ? getApiUrl(`/api/properties/${p.id}/media/${p.primaryPhotoId}`)
                  : null;
                return `
                  <tr>
                    <td class="font-mono font-semibold">${esc(o.code)}</td>
                    <td>
                      <div class="flex items-center gap-2">
                        <a href="${p ? `#/properties/${esc(p.id)}` : '#/operations'}" class="op-list-thumb">
                          ${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="${esc(p?.title || '')}" loading="lazy" />` : icons.image}
                        </a>
                        <span>${esc(p ? `${p.code} — ${p.title}` : o.propertyId)}</span>
                      </div>
                    </td>
                    <td>${esc(c?.fullName || '—')}</td>
                    <td>${esc(LABELS.operationType[o.operationType])}</td>
                    <td class="font-semibold">${formatMoney(o.agreedPrice, o.currency)}</td>
                    <td class="text-sm text-muted">${formatMoney(o.commissionAmount, o.currency)} (${o.commissionPercent}%)</td>
                    <td>${statusBadge(o.status, LABELS.operationStatus)}</td>
                    <td style="text-align:right; white-space:nowrap;">
                      <button class="btn btn-ghost btn-sm" data-detail-op="${esc(o.id)}">Historial</button>
                      ${can('operations:write') ? `<button class="btn btn-secondary btn-sm" data-stage-op="${esc(o.id)}">Cambiar etapa</button>` : ''}
                      ${can('operations:delete') ? `<button class="btn btn-ghost btn-icon" data-del-op="${esc(o.id)}">${icons.trash}</button>` : ''}
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  root.querySelectorAll('[data-detail-op]').forEach((b) =>
    b.addEventListener('click', () => openOperationDetailModal(b.dataset.detailOp))
  );
  root.querySelectorAll('[data-stage-op]').forEach((b) =>
    b.addEventListener('click', () => {
      const op = items.find((x) => x.id === b.dataset.stageOp);
      openStageModal(op, () => loadOperations(container));
    })
  );
  root.querySelectorAll('[data-del-op]').forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar operación',
        message: '¿Confirmás eliminar esta operación?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      try {
        await api.delete(`/api/operations/${b.dataset.delOp}`);
        showToast('Operación eliminada');
        await loadOperations(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    })
  );
}

function openStageModal(op, onSaved) {
  openModal({
    title: `Cambiar etapa — ${op.code}`,
    size: 'modal-sm',
    bodyHtml: `
      <form id="stage-form" class="flex" style="flex-direction:column; gap:14px;">
        <div class="form-group">
          <label class="form-label">Nueva etapa</label>
          <select class="form-select" name="status" required>
            ${STAGES.map((st) => `<option value="${st}" ${op.status === st ? 'selected' : ''}>${esc(LABELS.operationStatus[st])}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Nota para el historial</label>
          <textarea class="form-textarea" name="note" placeholder="Detalle del avance o motivo del cambio"></textarea>
        </div>
        <div id="st-err" class="form-error"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="stage-form" class="btn btn-primary">Actualizar etapa</button>
    `,
    onMount: (overlay, close) => {
      overlay.querySelector('#stage-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api.patch(`/api/operations/${op.id}/status`, {
            status: fd.get('status'),
            note: fd.get('note'),
            expectedVersion: op.version,
          });
          showToast('Etapa actualizada');
          if (res.propertyWarning) showToast(res.propertyWarning, 'warning');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#st-err').textContent = err.message;
        }
      });
    },
  });
}

async function openOperationDetailModal(id) {
  const { item: op, related } = await api.get(`/api/operations/${id}`);
  const primaryPhoto =
    (related.property?.photos || []).find((ph) => ph.isPrimary) || (related.property?.photos || [])[0] || null;
  const thumbUrl =
    related.property && primaryPhoto
      ? getApiUrl(`/api/properties/${related.property.id}/media/${primaryPhoto.id}`)
      : null;

  openModal({
    title: `Operación ${op.code}`,
    size: 'modal-lg',
    bodyHtml: `
      ${
        related.property
          ? `
            <div class="flex items-center gap-3 mb-4" style="padding:10px; background:#FAFAFA; border:1px solid var(--color-gray-border); border-radius:8px;">
              <a href="#/properties/${esc(related.property.id)}" data-close-modal class="visit-thumb" style="width:84px; height:64px;">
                ${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="${esc(related.property.title)}" />` : icons.image}
              </a>
              <div style="min-width:0;">
                <div class="font-mono text-xs text-muted">${esc(related.property.code)}</div>
                <div class="font-semibold">${esc(related.property.title)}</div>
                <div class="text-xs text-muted">${esc(related.property.address || '')}${related.property.city ? `, ${esc(related.property.city)}` : ''}</div>
              </div>
            </div>
          `
          : ''
      }
      <div class="spec-list mb-4">
        <div class="spec-box"><div class="spec-box-label">Propiedad</div><div class="spec-box-value">${esc(related.property ? `${related.property.code} — ${related.property.title}` : '—')}</div></div>
        <div class="spec-box"><div class="spec-box-label">Cliente</div><div class="spec-box-value">${esc(related.client?.fullName || '—')}</div></div>
        <div class="spec-box"><div class="spec-box-label">Precio acordado</div><div class="spec-box-value">${formatMoney(op.agreedPrice, op.currency)}</div></div>
        <div class="spec-box"><div class="spec-box-label">Comisión</div><div class="spec-box-value">${formatMoney(op.commissionAmount, op.currency)} (${op.commissionPercent}%)</div></div>
      </div>
      <div class="form-section-title">Historial de cambios de estado</div>
      ${(op.statusHistory || [])
        .map(
          (h) => `
            <div class="flex justify-between items-center" style="padding:9px 0; border-bottom:1px solid var(--color-gray-border);">
              <div>
                <div class="font-medium">${h.from ? `${esc(LABELS.operationStatus[h.from])} → ` : ''}${esc(LABELS.operationStatus[h.to] || h.to)}</div>
                <div class="text-xs text-muted">${esc(h.note || '')} · ${esc(h.userName || '')}</div>
              </div>
              <span class="text-xs text-muted font-mono">${formatDateTime(h.date)}</span>
            </div>
          `
        )
        .join('')}
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>Cerrar</button>`,
  });
}

async function openOperationModal(existing, onSaved) {
  const [propsRes, clientsRes, usersRes] = await Promise.all([
    api.get('/api/properties?pageSize=100'),
    api.get('/api/clients'),
    api.get('/api/users'),
  ]);
  const props = propsRes.items || [];
  const clients = clientsRes.items || [];
  const users = usersRes.items || [];

  openModal({
    title: 'Nueva operación',
    size: 'modal-lg',
    bodyHtml: `
      <form id="op-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Propiedad *</label>
            <div id="op-prop-combo"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Cliente interesado *</label>
            <div id="op-client-combo"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Agente responsable</label>
            <select class="form-select" name="agentId">
              ${users.map((u) => `<option value="${esc(u.id)}" ${u.id === store.user?.id ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Tipo de operación</label>
            <select class="form-select" name="operationType">
              <option value="venta">Venta</option>
              <option value="alquiler">Alquiler</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Estado inicial</label>
            <select class="form-select" name="status">
              ${STAGES.map((st) => `<option value="${st}">${esc(LABELS.operationStatus[st])}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Precio acordado *</label>
            <input class="form-input" name="agreedPrice" type="number" min="0" required />
          </div>
          <div class="form-group">
            <label class="form-label">Moneda</label>
            <select class="form-select" name="currency">
              <option value="USD">USD</option>
              <option value="ARS">ARS</option>
              <option value="EUR">EUR</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Comisión (%)</label>
            <input class="form-input" name="commissionPercent" type="number" min="0" max="50" step="0.5" value="${store.agency?.commissionDefaultPercent ?? 3}" />
          </div>
          <div class="form-group">
            <label class="form-label">Fecha estimada de cierre</label>
            <input class="form-input" name="expectedCloseDate" type="date" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Observaciones</label>
            <textarea class="form-textarea" name="notes"></textarea>
          </div>
        </div>
        <div id="op-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="op-form" class="btn btn-primary">Crear operación</button>
    `,
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#op-form');

      const propItems = props.map((p) => ({
        id: p.id,
        label: `${p.code} — ${p.title}`,
        sub: `${formatMoney(p.price, p.currency)} · ${LABELS.propertyStatus[p.status] || p.status} · ${p.city || ''}`,
        searchText: `${p.address || ''} ${p.city || ''}`,
        thumbUrl: p.primaryPhotoId ? getApiUrl(`/api/properties/${p.id}/media/${p.primaryPhotoId}`) : null,
        raw: p,
      }));
      mountSearchableSelect(overlay.querySelector('#op-prop-combo'), {
        name: 'propertyId',
        items: propItems,
        placeholder: 'Escribí para buscar propiedad...',
        required: true,
        showThumbnail: true,
        onChange: (sel) => {
          const p = sel?.raw;
          if (p) {
            form.querySelector('[name="agreedPrice"]').value = p.price || 0;
            form.querySelector('[name="currency"]').value = p.currency || 'USD';
            if (p.operationType === 'alquiler') form.querySelector('[name="operationType"]').value = 'alquiler';
          }
        },
      });

      const clientItems = clients.map((c) => ({
        id: c.id,
        label: c.fullName,
        sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
        searchText: `${c.email || ''} ${c.phone || ''}`,
      }));
      mountSearchableSelect(overlay.querySelector('#op-client-combo'), {
        name: 'clientId',
        items: clientItems,
        placeholder: 'Buscar cliente por nombre, DNI o teléfono...',
        required: true,
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          await api.post('/api/operations', {
            propertyId: fd.get('propertyId'),
            clientId: fd.get('clientId'),
            agentId: fd.get('agentId'),
            operationType: fd.get('operationType'),
            status: fd.get('status'),
            agreedPrice: Number(fd.get('agreedPrice')),
            currency: fd.get('currency'),
            commissionPercent: Number(fd.get('commissionPercent')),
            expectedCloseDate: fd.get('expectedCloseDate') || null,
            notes: fd.get('notes'),
          });
          showToast('Operación creada');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#op-err').textContent = err.message;
        }
      });
    },
  });
}

