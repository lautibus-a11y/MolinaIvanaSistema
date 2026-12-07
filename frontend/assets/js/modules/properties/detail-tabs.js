import { api, getApiUrl } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { buildWhatsAppUrl, esc, formatBytes, formatDate, formatDateTime, formatMoney, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';
import { mountSearchableSelect } from '../../components/searchable-select.js';
import { openClientModal } from '../clients/index.js';
import { openDocumentPreviewModal, openWordEditorModal } from '../documents/index.js';

function photoUrl(propId, mediaId) {
  return getApiUrl(`/api/properties/${propId}/media/${mediaId}`);
}

// === 1. INFORMACIÓN GENERAL (+ Nueva operación) ===
export function renderTabGeneral(root, prop, primaryPhoto, related, reload) {
  root.innerHTML = `
    <div class="detail-grid">
      <div>
        <div class="gallery-hero">
          ${
            primaryPhoto
              ? `<img src="${esc(photoUrl(prop.id, primaryPhoto.id))}" alt="${esc(prop.title)}" />`
              : `<div class="property-placeholder">${icons.image}<span>Esta propiedad aún no tiene fotografías cargadas</span></div>`
          }
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Descripción</h3></div>
          <div class="card-body">
            <p class="text-secondary" style="white-space:pre-line;">${esc(prop.description || 'Sin descripción registrada.')}</p>
            ${
              prop.features?.length
                ? `<div class="flex gap-2 mt-4" style="flex-wrap:wrap;">${prop.features
                    .map((f) => `<span class="badge badge-neutral">${esc(f)}</span>`)
                    .join('')}</div>`
                : ''
            }
          </div>
        </div>
      </div>

      <div class="flex" style="flex-direction:column; gap:16px;">
        <div class="card">
          <div class="card-body">
            <div class="text-xs text-muted">PRECIO PUBLICADO</div>
            <div style="font-size:26px; font-weight:700; letter-spacing:-0.02em; margin:4px 0 12px;">
              ${formatMoney(prop.price, prop.currency)}
            </div>
            <div class="spec-list">
              <div class="spec-box"><div class="spec-box-label">Tipo</div><div class="spec-box-value">${esc(LABELS.propertyType[prop.type] || prop.type)}</div></div>
              <div class="spec-box"><div class="spec-box-label">Sup. total</div><div class="spec-box-value">${prop.totalArea ? `${prop.totalArea} m²` : '—'}</div></div>
              <div class="spec-box"><div class="spec-box-label">Sup. cubierta</div><div class="spec-box-value">${prop.coveredArea ? `${prop.coveredArea} m²` : '—'}</div></div>
              <div class="spec-box"><div class="spec-box-label">Ambientes</div><div class="spec-box-value">${prop.rooms ?? '—'}</div></div>
              <div class="spec-box"><div class="spec-box-label">Dormitorios</div><div class="spec-box-value">${prop.bedrooms ?? '—'}</div></div>
              <div class="spec-box"><div class="spec-box-label">Baños</div><div class="spec-box-value">${prop.bathrooms ?? '—'}</div></div>
              <div class="spec-box"><div class="spec-box-label">Cochera</div><div class="spec-box-value">${prop.garage ? 'Sí' : 'No'}</div></div>
              <div class="spec-box"><div class="spec-box-label">Agente</div><div class="spec-box-value truncate">${esc(related.agent?.fullName || '—')}</div></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Operaciones vinculadas (${related.operations.length})</h3>
            ${
              can('operations:write')
                ? `<button class="btn btn-primary btn-sm" id="btn-prop-new-op">${icons.plus} Nueva operación</button>`
                : ''
            }
          </div>
          <div class="card-body">
            ${
              related.operations.length
                ? related.operations
                    .map(
                      (o) => `
                        <div class="flex items-center justify-between" style="padding:8px 0; border-bottom:1px solid var(--color-gray-border);">
                          <div>
                            <div class="font-mono font-semibold text-sm">${esc(o.code)} · ${esc(LABELS.operationType[o.operationType] || o.operationType)}</div>
                            <div class="text-xs text-muted">${formatMoney(o.agreedPrice, o.currency)}</div>
                          </div>
                          ${statusBadge(o.status, LABELS.operationStatus)}
                        </div>
                      `
                    )
                    .join('')
                : `<p class="text-sm text-muted">Sin operaciones asociadas.</p>`
            }
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-prop-new-op')?.addEventListener('click', () => openQuickOperationModal(prop, reload));
}

async function openQuickOperationModal(prop, onSaved) {
  const [clientsRes, usersRes] = await Promise.all([
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/users').catch(() => ({ items: [] })),
  ]);
  const clients = clientsRes.items || [];
  const users = usersRes.items || [];
  const defaultOpType = prop.operationType === 'alquiler' ? 'alquiler' : 'venta';

  openModal({
    title: `Nueva operación — ${prop.code}`,
    bodyHtml: `
      <form id="prop-quick-op-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Cliente interesado *</label>
            <div id="prop-qop-client-combo"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Tipo de operación</label>
            <select class="form-select" name="operationType">
              <option value="venta" ${defaultOpType === 'venta' ? 'selected' : ''}>Venta</option>
              <option value="alquiler" ${defaultOpType === 'alquiler' ? 'selected' : ''}>Alquiler</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Estado inicial</label>
            <select class="form-select" name="status">
              ${Object.entries(LABELS.operationStatus)
                .map(([k, v]) => `<option value="${k}">${esc(v)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Precio acordado *</label>
            <input class="form-input" name="agreedPrice" type="number" min="0" required value="${prop.price || 0}" />
          </div>
          <div class="form-group">
            <label class="form-label">Moneda</label>
            <select class="form-select" name="currency">
              ${['USD', 'ARS', 'EUR'].map((c) => `<option value="${c}" ${(prop.currency || 'USD') === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Comisión (%)</label>
            <input class="form-input" name="commissionPercent" type="number" min="0" max="50" step="0.5" value="${store.agency?.commissionDefaultPercent ?? 3}" />
          </div>
          <div class="form-group">
            <label class="form-label">Agente responsable</label>
            <select class="form-select" name="agentId">
              ${users.map((u) => `<option value="${esc(u.id)}" ${(prop.agentId || store.user?.id) === u.id ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Observaciones</label>
            <textarea class="form-textarea" name="notes"></textarea>
          </div>
        </div>
        <div id="prop-op-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="prop-quick-op-form" class="btn btn-primary">Crear operación</button>
    `,
    onMount: (overlay, close) => {
      mountSearchableSelect(overlay.querySelector('#prop-qop-client-combo'), {
        name: 'clientId',
        items: clients.map((c) => ({
          id: c.id,
          label: c.fullName,
          sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
        })),
        placeholder: 'Escribí para buscar cliente...',
        required: true,
      });

      overlay.querySelector('#prop-quick-op-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api.post('/api/operations', {
            propertyId: prop.id,
            clientId: fd.get('clientId'),
            ownerId: prop.ownerId || null,
            agentId: fd.get('agentId'),
            operationType: fd.get('operationType'),
            status: fd.get('status'),
            agreedPrice: Number(fd.get('agreedPrice')),
            currency: fd.get('currency'),
            commissionPercent: Number(fd.get('commissionPercent')),
            notes: fd.get('notes'),
          });
          showToast('Operación creada y vinculada a la propiedad');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#prop-op-err').textContent = err.message;
        }
      });
    },
  });
}

// === 2. PROPIETARIO (Asignar existente, Crear y asignar, Editar, Cambiar, Desvincular) ===
export async function renderTabOwner(root, prop, owner, reload) {
  const clientsRes = await api.get('/api/clients').catch(() => ({ items: [] }));
  const clients = clientsRes.items || [];
  const canEdit = can('properties:write');

  if (!owner) {
    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Asignar propietario a ${esc(prop.code)}</h3>
          ${
            canEdit && can('clients:write')
              ? `<button class="btn btn-primary btn-sm" id="btn-create-owner">${icons.plus} Crear nuevo propietario</button>`
              : ''
          }
        </div>
        <div class="card-body">
          <p class="text-sm text-muted mb-4">Esta propiedad aún no tiene propietario asociado. Podés seleccionar un cliente existente o crear uno nuevo directamente aquí.</p>
          ${
            canEdit
              ? `
                <div class="flex gap-2" style="flex-wrap:wrap; align-items:flex-end;">
                  <div class="form-group" style="flex:1; min-width:240px;">
                    <label class="form-label">Buscar y seleccionar cliente existente</label>
                    <div id="owner-existing-combo"></div>
                  </div>
                  <button class="btn btn-secondary" id="btn-assign-owner" style="height:38px;">Asignar propietario</button>
                </div>
              `
              : ''
          }
        </div>
      </div>
    `;
  } else {
    const waUrl = buildWhatsAppUrl(
      owner.whatsapp || owner.phone,
      `Hola ${owner.fullName}, te contactamos por la propiedad ${prop.code} (${prop.title}).`
    );
    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${esc(owner.fullName)}</h3>
            <div class="flex gap-2 mt-1">
              ${(owner.roles || []).map((r) => `<span class="badge badge-neutral">${esc(LABELS.clientRole[r] || r)}</span>`).join('')}
            </div>
          </div>
          <div class="flex gap-2" style="flex-wrap:wrap;">
            ${
              waUrl
                ? `<a class="btn btn-whatsapp btn-sm" href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer">${icons.whatsapp} WhatsApp</a>`
                : ''
            }
            ${can('clients:write') ? `<button class="btn btn-secondary btn-sm" id="btn-edit-owner">${icons.edit} Editar datos</button>` : ''}
            ${canEdit ? `<button class="btn btn-secondary btn-sm" id="btn-change-owner">Cambiar</button>` : ''}
            ${canEdit ? `<button class="btn btn-danger btn-sm" id="btn-unlink-owner">Desvincular</button>` : ''}
          </div>
        </div>
        <div class="card-body">
          <div class="spec-list">
            <div class="spec-box"><div class="spec-box-label">DNI / ID</div><div class="spec-box-value">${esc(owner.dni || '—')}</div></div>
            <div class="spec-box"><div class="spec-box-label">Teléfono</div><div class="spec-box-value">${esc(owner.phone || '—')}</div></div>
            <div class="spec-box"><div class="spec-box-label">WhatsApp</div><div class="spec-box-value">${esc(owner.whatsapp || '—')}</div></div>
            <div class="spec-box"><div class="spec-box-label">Correo</div><div class="spec-box-value">${esc(owner.email || '—')}</div></div>
            <div class="spec-box"><div class="spec-box-label">Dirección</div><div class="spec-box-value">${esc(owner.address || '—')}</div></div>
          </div>
          ${owner.notes ? `<div class="mt-4"><div class="text-xs text-muted">OBSERVACIONES</div><p class="text-sm text-secondary mt-1">${esc(owner.notes)}</p></div>` : ''}
        </div>
      </div>
    `;
  }

  let ownerCombo = null;
  const ownerComboHost = root.querySelector('#owner-existing-combo');
  if (ownerComboHost) {
    ownerCombo = mountSearchableSelect(ownerComboHost, {
      name: 'ownerIdSelect',
      items: clients.map((c) => ({
        id: c.id,
        label: c.fullName,
        sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
      })),
      placeholder: 'Escribí nombre, DNI o teléfono del cliente...',
    });
  }

  root.querySelector('#btn-assign-owner')?.addEventListener('click', async () => {
    const ownerId = ownerCombo?.getValue();
    if (!ownerId) {
      showToast('Seleccioná un cliente para asignar', 'warning');
      return;
    }
    try {
      await api.put(`/api/properties/${prop.id}`, { ownerId, expectedVersion: prop.version });
      showToast('Propietario asignado correctamente');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  root.querySelector('#btn-create-owner')?.addEventListener('click', () => {
    openOwnerModal(null, async (createdClient) => {
      await api.put(`/api/properties/${prop.id}`, { ownerId: createdClient.id, expectedVersion: prop.version });
      showToast(`Propietario "${createdClient.fullName}" creado y vinculado`);
      await reload();
    });
  });

  root.querySelector('#btn-edit-owner')?.addEventListener('click', () => {
    openOwnerModal(owner, async () => {
      showToast('Datos del propietario actualizados');
      await reload();
    });
  });

  root.querySelector('#btn-change-owner')?.addEventListener('click', () => {
    openModal({
      title: `Cambiar propietario — ${prop.code}`,
      size: 'modal-sm',
      bodyHtml: `
        <div class="flex" style="flex-direction:column; gap:12px;">
          <div class="form-group">
            <label class="form-label">Nuevo propietario</label>
            <select class="form-select" id="modal-new-owner">
              ${clients
                .map((c) => `<option value="${esc(c.id)}" ${c.id === owner.id ? 'selected' : ''}>${esc(c.fullName)}${c.dni ? ` (DNI ${esc(c.dni)})` : ''}</option>`)
                .join('')}
            </select>
          </div>
          ${can('clients:write') ? `<button type="button" class="btn btn-secondary btn-sm" id="modal-create-new-owner">${icons.plus} O crear uno nuevo</button>` : ''}
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
        <button type="button" class="btn btn-primary" id="modal-save-owner">Guardar</button>
      `,
      onMount: (overlay, close) => {
        overlay.querySelector('#modal-save-owner').addEventListener('click', async () => {
          const nextId = overlay.querySelector('#modal-new-owner').value;
          try {
            await api.put(`/api/properties/${prop.id}`, { ownerId: nextId, expectedVersion: prop.version });
            showToast('Propietario actualizado');
            close();
            await reload();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        overlay.querySelector('#modal-create-new-owner')?.addEventListener('click', () => {
          close();
          openOwnerModal(null, async (createdClient) => {
            await api.put(`/api/properties/${prop.id}`, { ownerId: createdClient.id, expectedVersion: prop.version });
            showToast(`Propietario "${createdClient.fullName}" creado y vinculado`);
            await reload();
          });
        });
      },
    });
  });

  root.querySelector('#btn-unlink-owner')?.addEventListener('click', async () => {
    const ok = await confirmAction({
      title: 'Desvincular propietario',
      message: `¿Desvincular a "${owner.fullName}" de esta propiedad? El cliente seguirá existiendo en el módulo Clientes.`,
      confirmLabel: 'Desvincular',
      danger: false,
    });
    if (!ok) return;
    await api.put(`/api/properties/${prop.id}`, { ownerId: null, expectedVersion: prop.version });
    showToast('Propietario desvinculado');
    await reload();
  });
}

function openOwnerModal(existing, onDone) {
  const c = existing || { roles: ['propietario'] };
  openModal({
    title: existing ? 'Editar propietario' : 'Nuevo propietario',
    bodyHtml: `
      <form id="prop-owner-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Nombre y apellido *</label>
            <input class="form-input" name="fullName" required value="${esc(c.fullName || '')}" placeholder="Ej. María González" />
          </div>
          <div class="form-group">
            <label class="form-label">DNI / Identificación</label>
            <input class="form-input" name="dni" value="${esc(c.dni || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Correo electrónico</label>
            <input class="form-input" name="email" type="text" value="${esc(c.email || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Teléfono</label>
            <input class="form-input" name="phone" type="text" value="${esc(c.phone || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">WhatsApp</label>
            <input class="form-input" name="whatsapp" type="text" value="${esc(c.whatsapp || '')}" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Dirección</label>
            <input class="form-input" name="address" value="${esc(c.address || '')}" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Observaciones</label>
            <textarea class="form-textarea" name="notes">${esc(c.notes || '')}</textarea>
          </div>
        </div>
        <div id="own-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="prop-owner-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Crear y asignar'}</button>
    `,
    onMount: (overlay, close) => {
      overlay.querySelector('#prop-owner-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const roles = existing?.roles?.length
          ? [...new Set([...existing.roles, 'propietario'])]
          : ['propietario'];
        const payload = {
          fullName: fd.get('fullName'),
          dni: fd.get('dni'),
          email: fd.get('email'),
          phone: fd.get('phone'),
          whatsapp: fd.get('whatsapp'),
          address: fd.get('address'),
          notes: fd.get('notes'),
          roles,
          expectedVersion: existing?.version,
        };
        try {
          const res = existing
            ? await api.put(`/api/clients/${existing.id}`, payload)
            : await api.post('/api/clients', payload);
          close();
          await onDone(res.item);
        } catch (err) {
          overlay.querySelector('#own-err').textContent = err.message;
        }
      });
    },
  });
}

// === 3. INTERESADOS (Crear vinculado, Vincular existente, Seguimiento, Desvincular) ===
export async function renderTabInterested(root, prop, linkedList, reload) {
  const allRes = await api.get('/api/interested').catch(() => ({ items: [] }));
  const linkedIds = new Set(linkedList.map((i) => i.id));
  const unlinked = (allRes.items || []).filter((i) => !linkedIds.has(i.id));
  const canWrite = can('interested:write');

  root.innerHTML = `
    ${
      canWrite
        ? `
          <div class="toolbar justify-between">
            <div class="flex gap-2 items-center" style="flex:1; flex-wrap:wrap;">
              ${
                unlinked.length
                  ? `
                    <select class="form-select" id="select-link-int" style="min-width:220px;">
                      <option value="">Vincular interesado existente...</option>
                      ${unlinked.map((i) => `<option value="${esc(i.id)}">${esc(i.fullName)} (${esc(i.phone || i.email || 'sin contacto')})</option>`).join('')}
                    </select>
                    <button class="btn btn-secondary btn-sm" id="btn-link-int">Vincular</button>
                  `
                  : `<span class="text-sm text-muted">Agregá un nuevo interesado directamente para esta propiedad.</span>`
              }
            </div>
            <button class="btn btn-primary btn-sm" id="btn-new-prop-int">${icons.plus} Nuevo interesado</button>
          </div>
        `
        : ''
    }

    ${
      linkedList.length
        ? `
          <div class="card table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Contacto</th>
                  <th>Presupuesto</th>
                  <th>Estado</th>
                  <th>Próximo seguimiento</th>
                  <th style="text-align:right;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                ${linkedList
                  .map(
                    (i) => `
                      <tr>
                        <td class="font-semibold">${esc(i.fullName)}</td>
                        <td class="text-sm text-muted">${esc(i.phone || i.email || '—')}</td>
                        <td>${i.budgetMax ? formatMoney(i.budgetMax, i.currency) : '—'}</td>
                        <td>${statusBadge(i.status)}</td>
                        <td class="text-sm">${formatDate(i.nextFollowUp)}</td>
                        <td style="text-align:right; white-space:nowrap;">
                          ${canWrite ? `<button class="btn btn-secondary btn-sm" data-log-prop-int="${esc(i.id)}">Seguimiento</button>` : ''}
                          ${canWrite ? `<button class="btn btn-ghost btn-sm" data-unlink-int="${esc(i.id)}">Desvincular</button>` : ''}
                        </td>
                      </tr>
                    `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        : emptyState({
            title: 'Sin interesados vinculados',
            description: 'Registrá un nuevo interesado o vinculá uno existente a esta propiedad.',
          })
    }
  `;

  root.querySelector('#btn-link-int')?.addEventListener('click', async () => {
    const intId = root.querySelector('#select-link-int')?.value;
    if (!intId) {
      showToast('Seleccioná un interesado para vincular', 'warning');
      return;
    }
    const { item } = await api.get(`/api/interested/${intId}`);
    const nextIds = [...new Set([...(item.propertyIds || []), prop.id])];
    await api.put(`/api/interested/${intId}`, { propertyIds: nextIds, expectedVersion: item.version });
    showToast('Interesado vinculado a la propiedad');
    await reload();
  });

  root.querySelector('#btn-new-prop-int')?.addEventListener('click', () => {
    openModal({
      title: `Nuevo interesado — ${prop.code}`,
      bodyHtml: `
        <form id="prop-int-form">
          <div class="form-grid">
            <div class="form-group span-2">
              <label class="form-label">Nombre completo *</label>
              <input class="form-input" name="fullName" required />
            </div>
            <div class="form-group">
              <label class="form-label">Teléfono / WhatsApp</label>
              <input class="form-input" name="phone" />
            </div>
            <div class="form-group">
              <label class="form-label">Correo electrónico</label>
              <input class="form-input" name="email" type="text" />
            </div>
            <div class="form-group">
              <label class="form-label">Presupuesto máximo</label>
              <input class="form-input" name="budgetMax" type="number" min="0" value="${prop.price || ''}" />
            </div>
            <div class="form-group">
              <label class="form-label">Moneda</label>
              <select class="form-select" name="currency">
                ${['USD', 'ARS', 'EUR'].map((c) => `<option value="${c}" ${(prop.currency || 'USD') === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Próximo seguimiento</label>
              <input class="form-input" name="nextFollowUp" type="date" />
            </div>
            <div class="form-group">
              <label class="form-label">Estado</label>
              <select class="form-select" name="status">
                <option value="activo">Activo</option>
                <option value="en_seguimiento">En seguimiento</option>
              </select>
            </div>
            <div class="form-group span-2">
              <label class="form-label">Observaciones</label>
              <textarea class="form-textarea" name="notes"></textarea>
            </div>
          </div>
          <div id="pint-err" class="form-error mt-2"></div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
        <button type="submit" form="prop-int-form" class="btn btn-primary">Guardar interesado</button>
      `,
      onMount: (overlay, close) => {
        overlay.querySelector('#prop-int-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await api.post('/api/interested', {
              fullName: fd.get('fullName'),
              phone: fd.get('phone'),
              email: fd.get('email'),
              operationType: prop.operationType || 'venta',
              budgetMax: fd.get('budgetMax') !== '' ? Number(fd.get('budgetMax')) : null,
              currency: fd.get('currency'),
              desiredLocation: prop.city || '',
              nextFollowUp: fd.get('nextFollowUp') || null,
              status: fd.get('status'),
              notes: fd.get('notes'),
              propertyIds: [prop.id],
            });
            showToast('Interesado registrado y vinculado');
            close();
            await reload();
          } catch (err) {
            overlay.querySelector('#pint-err').textContent = err.message;
          }
        });
      },
    });
  });

  root.querySelectorAll('[data-log-prop-int]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const intId = btn.dataset.logPropInt;
      const person = linkedList.find((x) => x.id === intId);
      openModal({
        title: `Registrar seguimiento — ${person?.fullName || ''}`,
        size: 'modal-sm',
        bodyHtml: `
          <form id="prop-int-contact" class="flex" style="flex-direction:column; gap:12px;">
            <div class="form-group">
              <label class="form-label">Canal</label>
              <select class="form-select" name="channel">
                <option value="whatsapp">WhatsApp</option>
                <option value="telefono">Teléfono</option>
                <option value="email">Correo electrónico</option>
                <option value="presencial">Presencial</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Próximo seguimiento</label>
              <input class="form-input" name="nextFollowUp" type="date" value="${esc(person?.nextFollowUp || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Resumen *</label>
              <textarea class="form-textarea" name="summary" required placeholder="Ej. Consultó por expensas y disponibilidad para visita"></textarea>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
          <button type="submit" form="prop-int-contact" class="btn btn-primary">Registrar</button>
        `,
        onMount: (overlay, close) => {
          overlay.querySelector('#prop-int-contact').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await api.post(`/api/interested/${intId}/contacts`, {
              channel: fd.get('channel'),
              nextFollowUp: fd.get('nextFollowUp') || null,
              summary: fd.get('summary'),
            });
            showToast('Seguimiento registrado');
            close();
            await reload();
          });
        },
      });
    });
  });

  root.querySelectorAll('[data-unlink-int]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const intId = btn.dataset.unlinkInt;
      const { item } = await api.get(`/api/interested/${intId}`);
      const nextIds = (item.propertyIds || []).filter((pid) => pid !== prop.id);
      await api.put(`/api/interested/${intId}`, { propertyIds: nextIds, expectedVersion: item.version });
      showToast('Interesado desvinculado de esta propiedad');
      await reload();
    });
  });
}

// === 4. VISITAS (Programar, Cambiar estado rápido, Editar, Eliminar) ===
export async function renderTabVisits(root, prop, list, reload) {
  const canWrite = can('visits:write');
  const canDel = can('visits:delete');

  root.innerHTML = `
    ${
      canWrite
        ? `
          <div class="toolbar justify-between">
            <span class="text-sm text-muted">Gestioná las visitas programadas y realizadas para ${esc(prop.code)}.</span>
            <button class="btn btn-primary btn-sm" id="btn-new-prop-visit">${icons.plus} Programar visita</button>
          </div>
        `
        : ''
    }

    ${
      list.length
        ? `
          <div class="card table-wrap desktop-only">
            <table class="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Horario</th>
                  <th>Título</th>
                  <th>Estado</th>
                  <th>Observaciones</th>
                  <th style="text-align:right;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map(
                    (v) => `
                      <tr>
                        <td class="font-mono text-sm" style="white-space:nowrap;">${formatDate(v.date)}</td>
                        <td class="text-sm" style="white-space:nowrap;">${esc(v.startTime)} - ${esc(v.endTime)}</td>
                        <td class="font-semibold">${esc(v.title)}</td>
                        <td>
                          ${
                            canWrite
                              ? `
                                <select class="form-select" data-vis-status="${esc(v.id)}" style="height:30px; font-size:12px; width:auto; padding:0 8px;">
                                  ${Object.entries(LABELS.visitStatus)
                                    .map(([k, l]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${esc(l)}</option>`)
                                    .join('')}
                                </select>
                              `
                              : statusBadge(v.status, LABELS.visitStatus)
                          }
                        </td>
                        <td class="text-sm text-muted">${esc(v.notes || '—')}</td>
                        <td style="text-align:right; white-space:nowrap;">
                          ${canWrite ? `<button class="btn btn-ghost btn-icon" data-edit-prop-vis="${esc(v.id)}" title="Editar">${icons.edit}</button>` : ''}
                          ${canDel ? `<button class="btn btn-ghost btn-icon" data-del-prop-vis="${esc(v.id)}" title="Eliminar">${icons.trash}</button>` : ''}
                        </td>
                      </tr>
                    `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <div class="visit-card-list mobile-only">
            ${list
              .map(
                (v) => `
                  <article class="visit-card status-${esc(v.status)}">
                    <div class="visit-card-top">
                      <span class="visit-datetime-pill">${formatDate(v.date)} · ${esc(v.startTime)}–${esc(v.endTime)} hs</span>
                      ${statusBadge(v.status, LABELS.visitStatus)}
                    </div>
                    <div class="font-semibold" style="font-size:14.5px;">${esc(v.title)}</div>
                    ${v.notes ? `<p class="text-xs text-muted">${esc(v.notes)}</p>` : ''}
                    ${
                      canWrite
                        ? `
                          <div class="form-group">
                            <label class="form-label text-xs">Cambiar estado</label>
                            <select class="form-select" data-vis-status="${esc(v.id)}">
                              ${Object.entries(LABELS.visitStatus)
                                .map(([k, l]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${esc(l)}</option>`)
                                .join('')}
                            </select>
                          </div>
                        `
                        : ''
                    }
                    <div class="visit-card-actions">
                      ${canWrite ? `<button class="btn btn-secondary btn-sm" data-edit-prop-vis="${esc(v.id)}">${icons.edit} Editar</button>` : ''}
                      ${canDel ? `<button class="btn btn-danger btn-sm" data-del-prop-vis="${esc(v.id)}">${icons.trash} Eliminar</button>` : ''}
                    </div>
                  </article>
                `
              )
              .join('')}
          </div>
        `
        : emptyState({
            title: 'Sin visitas registradas',
            description: 'Programá la primera visita para esta propiedad directamente desde aquí.',
          })
    }
  `;

  root.querySelector('#btn-new-prop-visit')?.addEventListener('click', () => openPropertyVisitModal(prop, null, reload));

  root.querySelectorAll('[data-vis-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const v = list.find((x) => x.id === sel.dataset.visStatus);
      await api.put(`/api/visits/${v.id}`, { status: sel.value, expectedVersion: v.version });
      showToast('Estado de visita actualizado');
      await reload();
    });
  });

  root.querySelectorAll('[data-edit-prop-vis]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = list.find((x) => x.id === btn.dataset.editPropVis);
      openPropertyVisitModal(prop, v, reload);
    });
  });

  root.querySelectorAll('[data-del-prop-vis]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar visita',
        message: '¿Confirmás eliminar esta visita de la propiedad?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/visits/${btn.dataset.delPropVis}`);
      showToast('Visita eliminada');
      await reload();
    });
  });
}

async function openPropertyVisitModal(prop, existing, onSaved) {
  const [clientsRes, usersRes] = await Promise.all([
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/users').catch(() => ({ items: [] })),
  ]);
  const v = existing || {
    title: `Visita a ${prop.code}`,
    date: new Date().toISOString().slice(0, 10),
    startTime: '11:00',
    endTime: '12:00',
    status: 'programada',
  };

  openModal({
    title: existing ? 'Editar visita' : `Programar visita — ${prop.code}`,
    bodyHtml: `
      <form id="prop-vis-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Título *</label>
            <input class="form-input" name="title" required value="${esc(v.title || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Fecha *</label>
            <input class="form-input" name="date" type="date" required value="${esc(v.date || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Estado</label>
            <select class="form-select" name="status">
              ${Object.entries(LABELS.visitStatus).map(([k, l]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Hora inicio *</label>
            <input class="form-input" name="startTime" type="time" required value="${esc(v.startTime || '11:00')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Hora fin</label>
            <input class="form-input" name="endTime" type="time" value="${esc(v.endTime || '12:00')}" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Cliente</label>
            <div class="inline-field-action">
              <div id="prop-vis-client-combo" class="combo-host"></div>
              ${
                can('clients:write')
                  ? `<button type="button" class="btn btn-secondary" id="btn-prop-vis-new-client" title="Crear nuevo cliente">${icons.plus} Nuevo</button>`
                  : ''
              }
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Responsable</label>
            <select class="form-select" name="agentId">
              ${(usersRes.items || []).map((u) => `<option value="${esc(u.id)}" ${(v.agentId || store.user?.id) === u.id ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Observaciones</label>
            <textarea class="form-textarea" name="notes">${esc(v.notes || '')}</textarea>
          </div>
        </div>
        <div id="pvis-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="prop-vis-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Programar visita'}</button>
    `,
    onMount: (overlay, close) => {
      const clientCombo = mountSearchableSelect(overlay.querySelector('#prop-vis-client-combo'), {
        name: 'clientId',
        items: (clientsRes.items || []).map((c) => ({
          id: c.id,
          label: c.fullName,
          sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
        })),
        value: v.clientId || '',
        placeholder: 'Escribí para buscar cliente...',
      });
      overlay.querySelector('#btn-prop-vis-new-client')?.addEventListener('click', () => {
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

      overlay.querySelector('#prop-vis-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          title: fd.get('title'),
          eventType: 'visita',
          propertyId: prop.id,
          clientId: fd.get('clientId') || null,
          agentId: fd.get('agentId'),
          date: fd.get('date'),
          startTime: fd.get('startTime'),
          endTime: fd.get('endTime'),
          status: fd.get('status'),
          notes: fd.get('notes'),
          expectedVersion: existing?.version,
        };
        try {
          if (existing) await api.put(`/api/visits/${existing.id}`, payload);
          else await api.post('/api/visits', payload);
          showToast(existing ? 'Visita actualizada' : 'Visita programada');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#pvis-err').textContent = err.message;
        }
      });
    },
  });
}

// === 5. DOCUMENTACIÓN (Subir a R2, Descargar, Eliminar) ===
export function renderTabDocuments(root, prop, list, reload) {
  const canWrite = can('documents:write');
  const canDel = can('documents:delete');

  root.innerHTML = `
    ${
      canWrite
        ? `
          <div class="toolbar justify-between">
            <span class="text-sm text-muted">Escrituras, planos, impuestos, contratos y reservas de ${esc(prop.code)}.</span>
            <div class="flex gap-2">
              <button class="btn btn-secondary btn-sm" id="btn-create-prop-doc">${icons.edit} Crear documento</button>
              <button class="btn btn-primary btn-sm" id="btn-new-prop-doc">${icons.upload} Subir archivo</button>
            </div>
          </div>
        `
        : ''
    }

    ${
      list.length
        ? `
          <div class="card table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Categoría</th>
                  <th>Vencimiento</th>
                  <th>Tamaño</th>
                  <th style="text-align:right;">Acciones</th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map(
                    (d) => `
                      <tr>
                        <td>
                          <div class="font-semibold">${esc(d.title)}</div>
                          <div class="text-xs text-muted">${esc(d.filename)}</div>
                        </td>
                        <td><span class="badge badge-neutral">${esc(LABELS.docCategory[d.category] || d.category)}</span></td>
                        <td class="font-mono text-sm">${formatDate(d.expirationDate)}</td>
                        <td class="text-sm text-muted">${formatBytes(d.size)}</td>
                        <td style="text-align:right; white-space:nowrap;">
                          <button class="btn btn-secondary btn-sm" data-prev-prop-doc="${esc(d.id)}">${icons.eye} Ver</button>
                          <a class="btn btn-ghost btn-icon" href="${esc(getApiUrl(`/api/documents/${d.id}/download`))}" target="_blank" title="Descargar">${icons.download}</a>
                          ${canDel ? `<button class="btn btn-ghost btn-icon" data-del-prop-doc="${esc(d.id)}" title="Eliminar">${icons.trash}</button>` : ''}
                        </td>
                      </tr>
                    `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        : emptyState({
            title: 'Sin documentación asociada',
            description: 'Subí escrituras, planos, impuestos o contratos directamente en esta pestaña.',
          })
    }
  `;

  root.querySelector('#btn-create-prop-doc')?.addEventListener('click', () => {
    openWordEditorModal(null, reload, {
      defaultPropertyId: prop.id,
      defaultClientId: prop.ownerId || '',
    });
  });

  root.querySelector('#btn-new-prop-doc')?.addEventListener('click', () => {
    openModal({
      title: `Subir documento — ${prop.code}`,
      bodyHtml: `
        <form id="prop-tab-doc-form">
          <div class="form-grid">
            <div class="form-group span-2">
              <label class="form-label">Archivo (PDF, imagen, Word, Excel — máx. 15 MB) *</label>
              <input class="form-input" type="file" name="file" required style="padding-top:6px;" />
            </div>
            <div class="form-group span-2">
              <label class="form-label">Título del documento *</label>
              <input class="form-input" name="title" required placeholder="Ej. Escritura, Plano municipal, Informe de dominio" />
            </div>
            <div class="form-group">
              <label class="form-label">Categoría</label>
              <select class="form-select" name="category">
                ${Object.entries(LABELS.docCategory).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Fecha de vencimiento</label>
              <input class="form-input" type="date" name="expirationDate" />
            </div>
          </div>
          <div id="pdoc-err" class="form-error mt-2"></div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
        <button type="submit" form="prop-tab-doc-form" class="btn btn-primary">Subir a R2</button>
      `,
      onMount: (overlay, close) => {
        overlay.querySelector('#prop-tab-doc-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          fd.append('propertyId', prop.id);
          if (prop.ownerId) fd.append('clientId', prop.ownerId);
          try {
            await api.upload('/api/documents', fd);
            showToast('Documento subido correctamente');
            close();
            await reload();
          } catch (err) {
            overlay.querySelector('#pdoc-err').textContent = err.message;
          }
        });
      },
    });
  });

  root.querySelectorAll('[data-prev-prop-doc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const doc = list.find((x) => x.id === btn.dataset.prevPropDoc);
      if (doc) openDocumentPreviewModal(doc, reload);
    });
  });

  root.querySelectorAll('[data-del-prop-doc]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar documento',
        message: '¿Confirmás eliminar este documento permanentemente de R2?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/documents/${btn.dataset.delPropDoc}`);
      showToast('Documento eliminado');
      await reload();
    });
  });
}

// === 6. HISTORIAL (+ Agregar nota manual) ===
export function renderTabHistory(root, prop, history, reload) {
  root.innerHTML = `
    ${
      can('properties:write')
        ? `
          <form id="prop-history-form" class="card card-body mb-4">
            <div class="flex gap-2" style="flex-wrap:wrap;">
              <input class="form-input" id="history-note-input" required placeholder="Agregar nota o novedad al historial de ${esc(prop.code)}..." style="flex:1; min-width:240px;" />
              <button type="submit" class="btn btn-primary">${icons.plus} Registrar nota</button>
            </div>
          </form>
        `
        : ''
    }

    <div class="card">
      <div class="card-body">
        ${
          history.length
            ? history
                .map(
                  (h) => `
                    <div class="flex items-center justify-between gap-3" style="padding:10px 0; border-bottom:1px solid var(--color-gray-border);">
                      <div>
                        <div class="font-medium">${esc(h.detail)}</div>
                        <div class="text-xs text-muted">Por ${esc(h.userName || 'Sistema')}</div>
                      </div>
                      <span class="text-xs text-muted font-mono">${formatDateTime(h.date)}</span>
                    </div>
                  `
                )
                .join('')
            : `<p class="text-sm text-muted">Sin movimientos en el historial.</p>`
        }
      </div>
    </div>
  `;

  root.querySelector('#prop-history-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = root.querySelector('#history-note-input');
    const detail = input.value.trim();
    if (!detail) return;
    try {
      await api.post(`/api/properties/${prop.id}/history`, {
        detail,
        expectedVersion: prop.version,
      });
      showToast('Nota registrada en el historial');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
