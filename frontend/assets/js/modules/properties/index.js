import { api, getApiUrl } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { esc, formatBytes, formatDate, formatDateTime, formatMoney, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, skeletonCards, statusBadge } from '../../components/ui.js';
import { mountSearchableSelect } from '../../components/searchable-select.js';
import {
  renderTabDocuments,
  renderTabGeneral,
  renderTabHistory,
  renderTabInterested,
  renderTabOwner,
  renderTabVisits,
} from './detail-tabs.js';

const state = {
  q: '',
  type: '',
  operationType: '',
  status: '',
  city: '',
  sort: 'newest',
  page: 1,
  pageSize: 12,
};

function photoUrl(propId, mediaId) {
  return getApiUrl(`/api/properties/${propId}/media/${mediaId}`);
}

export async function renderProperties(container, propertyId = null) {
  if (propertyId) {
    await renderPropertyDetail(container, propertyId);
    return;
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Propiedades</h1>
        <p>Cartera de inmuebles — vista visual por tarjetas</p>
      </div>
      ${
        can('properties:write')
          ? `<button class="btn btn-primary" id="btn-new-property">${icons.plus} Nueva propiedad</button>`
          : ''
      }
    </div>

    <div class="toolbar">
      <div class="search-box">
        ${icons.search}
        <input class="form-input" id="prop-search" placeholder="Buscar por código, título, dirección o localidad..." value="${esc(state.q)}" />
      </div>
      <select class="form-select" id="prop-type">
        <option value="">Todos los tipos</option>
        ${Object.entries(LABELS.propertyType)
          .map(([k, v]) => `<option value="${k}" ${state.type === k ? 'selected' : ''}>${esc(v)}</option>`)
          .join('')}
      </select>
      <select class="form-select" id="prop-op">
        <option value="">Todas las operaciones</option>
        ${Object.entries(LABELS.operationType)
          .map(([k, v]) => `<option value="${k}" ${state.operationType === k ? 'selected' : ''}>${esc(v)}</option>`)
          .join('')}
      </select>
      <select class="form-select" id="prop-status">
        <option value="">Todos los estados</option>
        ${Object.entries(LABELS.propertyStatus)
          .map(([k, v]) => `<option value="${k}" ${state.status === k ? 'selected' : ''}>${esc(v)}</option>`)
          .join('')}
      </select>
      <select class="form-select" id="prop-sort">
        <option value="newest" ${state.sort === 'newest' ? 'selected' : ''}>Más recientes</option>
        <option value="price_asc" ${state.sort === 'price_asc' ? 'selected' : ''}>Precio: menor a mayor</option>
        <option value="price_desc" ${state.sort === 'price_desc' ? 'selected' : ''}>Precio: mayor a menor</option>
        <option value="code" ${state.sort === 'code' ? 'selected' : ''}>Código interno</option>
      </select>
    </div>

    <div id="properties-grid-container">${skeletonCards(8)}</div>
    <div id="properties-pagination"></div>
  `;

  const reload = () => loadPropertyCards(container);

  let searchTimer;
  container.querySelector('#prop-search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = e.target.value;
      state.page = 1;
      reload();
    }, 220);
  });

  for (const [id, key] of [
    ['#prop-type', 'type'],
    ['#prop-op', 'operationType'],
    ['#prop-status', 'status'],
    ['#prop-sort', 'sort'],
  ]) {
    container.querySelector(id).addEventListener('change', (e) => {
      state[key] = e.target.value;
      state.page = 1;
      reload();
    });
  }

  container.querySelector('#btn-new-property')?.addEventListener('click', () => {
    openPropertyFormModal(null, reload);
  });

  await reload();
}

async function loadPropertyCards(container) {
  const gridRoot = container.querySelector('#properties-grid-container');
  const pagRoot = container.querySelector('#properties-pagination');
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.type) params.set('type', state.type);
  if (state.operationType) params.set('operationType', state.operationType);
  if (state.status) params.set('status', state.status);
  if (state.sort) params.set('sort', state.sort);
  params.set('page', String(state.page));
  params.set('pageSize', String(state.pageSize));

  const { items, pagination } = await api.get(`/api/properties?${params.toString()}`);

  if (!items.length) {
    gridRoot.innerHTML = emptyState({
      title: 'No se encontraron propiedades',
      description: 'Ajustá los filtros de búsqueda o registrá una nueva propiedad en el sistema.',
      actionHtml: can('properties:write')
        ? `<button class="btn btn-primary btn-sm" id="empty-new-prop">${icons.plus} Crear propiedad</button>`
        : '',
    });
    gridRoot.querySelector('#empty-new-prop')?.addEventListener('click', () =>
      openPropertyFormModal(null, () => loadPropertyCards(container))
    );
    pagRoot.innerHTML = '';
    return;
  }

  gridRoot.innerHTML = `
    <div class="property-grid">
      ${items.map((p) => renderPropertyCard(p)).join('')}
    </div>
  `;

  // Acciones de cada tarjeta
  gridRoot.querySelectorAll('[data-open-prop]').forEach((el) => {
    el.addEventListener('click', () => {
      window.location.hash = `#/properties/${el.dataset.openProp}`;
    });
  });

  gridRoot.querySelectorAll('[data-edit-prop]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const { item } = await api.get(`/api/properties/${btn.dataset.editProp}`);
      openPropertyFormModal(item, () => loadPropertyCards(container));
    });
  });

  gridRoot.querySelectorAll('[data-status-prop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prop = items.find((x) => x.id === btn.dataset.statusProp);
      openQuickStatusModal(prop, () => loadPropertyCards(container));
    });
  });

  gridRoot.querySelectorAll('[data-delete-prop]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const prop = items.find((x) => x.id === btn.dataset.deleteProp);
      const ok = await confirmAction({
        title: 'Eliminar propiedad',
        message: `¿Confirmás eliminar permanentemente "${prop.code} - ${prop.title}"? Esta acción también eliminará sus fotografías.`,
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      try {
        await api.delete(`/api/properties/${prop.id}`);
        showToast('Propiedad eliminada');
        await loadPropertyCards(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  // Paginación
  pagRoot.innerHTML =
    pagination.totalPages > 1
      ? `
        <div class="pagination">
          <span class="text-sm text-muted">Mostrando página ${pagination.page} de ${pagination.totalPages} (${pagination.total} propiedades)</span>
          <div class="flex gap-2">
            <button class="btn btn-secondary btn-sm" id="pg-prev" ${pagination.page <= 1 ? 'disabled' : ''}>Anterior</button>
            <button class="btn btn-secondary btn-sm" id="pg-next" ${pagination.page >= pagination.totalPages ? 'disabled' : ''}>Siguiente</button>
          </div>
        </div>
      `
      : `<div class="pagination"><span class="text-sm text-muted">${pagination.total} propiedad(es) encontrada(s)</span></div>`;

  pagRoot.querySelector('#pg-prev')?.addEventListener('click', () => {
    state.page--;
    loadPropertyCards(container);
  });
  pagRoot.querySelector('#pg-next')?.addEventListener('click', () => {
    state.page++;
    loadPropertyCards(container);
  });
}

function renderPropertyCard(p) {
  const imgSrc = p.primaryPhotoId ? photoUrl(p.id, p.primaryPhotoId) : null;
  const specs = [];
  if (p.rooms) specs.push(`${p.rooms} amb.`);
  if (p.bedrooms) specs.push(`${p.bedrooms} dorm.`);
  if (p.bathrooms) specs.push(`${p.bathrooms} baños`);
  if (p.totalArea) specs.push(`${p.totalArea} m²`);

  return `
    <article class="property-card">
      <div class="property-card-media" data-open-prop="${esc(p.id)}">
        ${
          imgSrc
            ? `<img src="${esc(imgSrc)}" alt="${esc(p.title)}" loading="lazy" />`
            : `<div class="property-placeholder">${icons.image}<span>Sin fotografía</span></div>`
        }
        <div class="property-card-badges">
          <span class="property-code-tag">${esc(p.code)}</span>
          ${statusBadge(p.status, LABELS.propertyStatus)}
        </div>
        ${p.photoCount ? `<span class="property-photo-count">${p.photoCount} foto${p.photoCount > 1 ? 's' : ''}</span>` : ''}
      </div>

      <div class="property-card-body">
        <div class="property-price-row">
          <span class="property-price">${formatMoney(p.price, p.currency)}</span>
          <span class="property-op-type">${esc(LABELS.operationType[p.operationType] || p.operationType)}</span>
        </div>
        <h3 class="property-title truncate" data-open-prop="${esc(p.id)}" title="${esc(p.title)}">${esc(p.title)}</h3>
        <div class="property-location truncate">
          <span>${esc(LABELS.propertyType[p.type] || p.type)} · ${esc(p.address)}, ${esc(p.city)}</span>
        </div>
        <div class="property-specs">
          ${specs.length ? specs.map((s) => `<span>${esc(s)}</span>`).join('') : '<span class="text-muted">Sin especificaciones</span>'}
        </div>
      </div>

      <div class="property-card-actions">
        <button class="btn btn-secondary btn-sm" data-open-prop="${esc(p.id)}">${icons.eye} Ver ficha</button>
        <div class="flex gap-2">
          ${
            can('properties:write')
              ? `
                <button class="btn btn-ghost btn-icon" title="Cambiar estado" data-status-prop="${esc(p.id)}">${icons.shield}</button>
                <button class="btn btn-ghost btn-icon" title="Editar" data-edit-prop="${esc(p.id)}">${icons.edit}</button>
              `
              : ''
          }
          ${
            can('properties:delete')
              ? `<button class="btn btn-ghost btn-icon" title="Eliminar" data-delete-prop="${esc(p.id)}">${icons.trash}</button>`
              : ''
          }
        </div>
      </div>
    </article>
  `;
}

function openQuickStatusModal(prop, onSaved) {
  const isClosed = prop.status === 'vendida' || prop.status === 'alquilada';
  openModal({
    title: `Cambiar estado — ${prop.code}`,
    size: 'modal-sm',
    bodyHtml: `
      <form id="quick-status-form" class="flex" style="flex-direction:column; gap:14px;">
        <div class="form-group">
          <label class="form-label">Estado comercial</label>
          <select class="form-select" name="status" required>
            ${Object.entries(LABELS.propertyStatus)
              .map(([k, v]) => `<option value="${k}" ${prop.status === k ? 'selected' : ''}>${esc(v)}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Motivo / observación ${isClosed ? '(recomendado al reabrir)' : '(opcional)'}</label>
          <input class="form-input" name="reason" placeholder="Ej. Operación cancelada, vuelve a la venta" />
        </div>
        ${
          isClosed
            ? `
              <label class="checkbox-chip">
                <input type="checkbox" name="forceReopen" checked />
                Confirmar reapertura de propiedad ${esc(prop.status)}
              </label>
            `
            : ''
        }
        <div id="qs-err" class="form-error"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="quick-status-form" class="btn btn-primary">Guardar estado</button>
    `,
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#quick-status-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          await api.patch(`/api/properties/${prop.id}/status`, {
            status: fd.get('status'),
            reason: fd.get('reason'),
            forceReopen: Boolean(form.querySelector('[name="forceReopen"]')?.checked),
            expectedVersion: prop.version,
          });
          showToast('Estado comercial actualizado');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#qs-err').textContent = err.message;
        }
      });
    },
  });
}

export async function openPropertyFormModal(existing, onSaved) {
  const [clientsRes, usersRes] = await Promise.all([
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/users').catch(() => ({ items: [] })),
  ]);
  const clients = clientsRes.items || [];
  const users = usersRes.items || [];
  const p = existing || {};

  openModal({
    title: existing ? `Editar propiedad — ${existing.code}` : 'Nueva propiedad',
    size: 'modal-lg',
    bodyHtml: `
      <form id="property-form">
        <div class="form-section-title" style="margin-top:0;">Datos principales</div>
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Título *</label>
            <input class="form-input" name="title" required value="${esc(p.title || '')}" placeholder="Ej. Departamento 3 ambientes con balcón al frente" />
          </div>
          <div class="form-group">
            <label class="form-label">Tipo de inmueble *</label>
            <select class="form-select" name="type" required>
              ${Object.entries(LABELS.propertyType)
                .map(([k, v]) => `<option value="${k}" ${(p.type || 'departamento') === k ? 'selected' : ''}>${esc(v)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Tipo de operación *</label>
            <select class="form-select" name="operationType" required>
              ${Object.entries(LABELS.operationType)
                .map(([k, v]) => `<option value="${k}" ${(p.operationType || 'venta') === k ? 'selected' : ''}>${esc(v)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Precio *</label>
            <input class="form-input" name="price" type="number" min="0" step="1" required value="${p.price ?? ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Moneda *</label>
            <select class="form-select" name="currency">
              ${['USD', 'ARS', 'EUR']
                .map((c) => `<option value="${c}" ${(p.currency || store.agency?.currencyDefault || 'USD') === c ? 'selected' : ''}>${c}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Estado comercial</label>
            <select class="form-select" name="status">
              ${Object.entries(LABELS.propertyStatus)
                .map(([k, v]) => `<option value="${k}" ${(p.status || 'disponible') === k ? 'selected' : ''}>${esc(v)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Agente responsable</label>
            <select class="form-select" name="agentId">
              ${users
                .map((u) => `<option value="${esc(u.id)}" ${(p.agentId || store.user?.id) === u.id ? 'selected' : ''}>${esc(u.fullName)}</option>`)
                .join('')}
            </select>
          </div>
        </div>

        <div class="form-section-title">Ubicación y propietario</div>
        <div class="form-grid-3">
          <div class="form-group">
            <label class="form-label">Dirección *</label>
            <input class="form-input" name="address" required value="${esc(p.address || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Localidad *</label>
            <input class="form-input" name="city" required value="${esc(p.city || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Provincia</label>
            <input class="form-input" name="province" value="${esc(p.province || '')}" />
          </div>
          <div class="form-group span-3">
            <label class="form-label">Propietario asociado</label>
            <div id="prop-form-owner-combo"></div>
          </div>
        </div>

        <div class="form-section-title">Características</div>
        <div class="form-grid-3">
          <div class="form-group">
            <label class="form-label">Superficie total (m²)</label>
            <input class="form-input" name="totalArea" type="number" min="0" value="${p.totalArea ?? ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Superficie cubierta (m²)</label>
            <input class="form-input" name="coveredArea" type="number" min="0" value="${p.coveredArea ?? ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Ambientes</label>
            <input class="form-input" name="rooms" type="number" min="0" value="${p.rooms ?? ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Dormitorios</label>
            <input class="form-input" name="bedrooms" type="number" min="0" value="${p.bedrooms ?? ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Baños</label>
            <input class="form-input" name="bathrooms" type="number" min="0" value="${p.bathrooms ?? ''}" />
          </div>
          <div class="form-group" style="justify-content:flex-end;">
            <label class="checkbox-chip" style="height:38px;">
              <input type="checkbox" name="garage" ${p.garage ? 'checked' : ''} /> Tiene cochera
            </label>
          </div>
          <div class="form-group span-3">
            <label class="form-label">Características adicionales (separadas por coma)</label>
            <input class="form-input" name="features" value="${esc((p.features || []).join(', '))}" placeholder="Balcón, Luminoso, Parrilla, Seguridad 24hs" />
          </div>
          <div class="form-group span-3">
            <label class="form-label">Descripción</label>
            <textarea class="form-textarea" name="description">${esc(p.description || '')}</textarea>
          </div>
        </div>

        ${
          !existing
            ? `
              <div class="form-section-title">Fotografías iniciales (opcional)</div>
              <div class="form-group">
                <input class="form-input" id="initial-photos" type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" style="padding-top:6px;" />
                <div id="initial-preview" class="media-grid mt-2"></div>
              </div>
            `
            : ''
        }

        <div class="form-section-title">Documentación de la propiedad (opcional)</div>
        <div class="card card-body" style="background:#FAFAFA; padding:14px;">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Categoría</label>
              <select class="form-select" id="prop-doc-cat">
                ${Object.entries(LABELS.docCategory)
                  .map(([k, v]) => `<option value="${k}">${esc(v)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Título del documento</label>
              <input class="form-input" id="prop-doc-title" placeholder="Ej. Escritura, Plano municipal, Informe de dominio" />
            </div>
            <div class="form-group">
              <label class="form-label">Archivo (PDF, imagen, Word, Excel — máx. 15 MB)</label>
              <input class="form-input" id="prop-doc-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.txt" style="padding-top:6px;" />
            </div>
            <div class="form-group">
              <label class="form-label">Vencimiento (opcional)</label>
              <div class="flex gap-2">
                <input class="form-input" id="prop-doc-exp" type="date" />
                <button type="button" class="btn btn-secondary" id="btn-add-prop-doc">${icons.plus} Agregar</button>
              </div>
            </div>
          </div>
          <div id="prop-docs-queue" class="mt-2"></div>
        </div>

        <div id="prop-form-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="property-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Crear propiedad'}</button>
    `,
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#property-form');
      mountSearchableSelect(overlay.querySelector('#prop-form-owner-combo'), {
        name: 'ownerId',
        items: clients.map((c) => ({
          id: c.id,
          label: c.fullName,
          sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
        })),
        value: p.ownerId || '',
        placeholder: 'Escribí para buscar propietario por nombre, DNI o teléfono...',
      });
      const fileInput = overlay.querySelector('#initial-photos');
      const previewEl = overlay.querySelector('#initial-preview');

      const docCatEl = overlay.querySelector('#prop-doc-cat');
      const docTitleEl = overlay.querySelector('#prop-doc-title');
      const docFileEl = overlay.querySelector('#prop-doc-file');
      const docExpEl = overlay.querySelector('#prop-doc-exp');
      const docQueueEl = overlay.querySelector('#prop-docs-queue');
      const queuedDocs = [];

      const renderDocQueue = () => {
        if (!queuedDocs.length) {
          docQueueEl.innerHTML = `<span class="text-xs text-muted">Podés adjuntar escrituras, planos, impuestos, tasaciones o contratos antes de guardar.</span>`;
          return;
        }
        docQueueEl.innerHTML = queuedDocs
          .map(
            (d, idx) => `
              <div class="flex items-center justify-between gap-2" style="padding:7px 10px; background:#FFFFFF; border:1px solid var(--color-gray-border); border-radius:6px; margin-top:6px;">
                <div style="min-width:0;">
                  <div class="flex items-center gap-2">
                    <span class="badge badge-neutral">${esc(LABELS.docCategory[d.category] || d.category)}</span>
                    <span class="font-medium text-sm truncate">${esc(d.title)}</span>
                  </div>
                  <div class="text-xs text-muted">${esc(d.file.name)} (${formatBytes(d.file.size)})${d.expirationDate ? ` · Vence ${formatDate(d.expirationDate)}` : ''}</div>
                </div>
                <button type="button" class="btn btn-ghost btn-icon" data-rm-doc="${idx}" title="Quitar">${icons.trash}</button>
              </div>
            `
          )
          .join('');
        docQueueEl.querySelectorAll('[data-rm-doc]').forEach((btn) => {
          btn.addEventListener('click', () => {
            queuedDocs.splice(Number(btn.dataset.rmDoc), 1);
            renderDocQueue();
          });
        });
      };

      const pushCurrentDocIfSelected = () => {
        const file = docFileEl?.files?.[0];
        if (!file) return false;
        queuedDocs.push({
          file,
          category: docCatEl.value || 'otro',
          title: (docTitleEl.value || '').trim() || file.name.replace(/\.[^/.]+$/, ''),
          expirationDate: docExpEl.value || '',
        });
        docFileEl.value = '';
        docTitleEl.value = '';
        docExpEl.value = '';
        renderDocQueue();
        return true;
      };

      overlay.querySelector('#btn-add-prop-doc')?.addEventListener('click', () => {
        const errEl = overlay.querySelector('#prop-form-err');
        if (!pushCurrentDocIfSelected()) {
          errEl.textContent = 'Seleccioná un archivo para agregar a la documentación.';
          return;
        }
        errEl.textContent = '';
      });

      renderDocQueue();

      fileInput?.addEventListener('change', () => {
        previewEl.innerHTML = '';
        for (const file of fileInput.files) {
          const url = URL.createObjectURL(file);
          const div = document.createElement('div');
          div.className = 'media-thumb-card';
          div.innerHTML = `<img class="media-thumb-img" src="${url}" alt="${esc(file.name)}" />`;
          previewEl.appendChild(div);
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = overlay.querySelector('#prop-form-err');
        errEl.textContent = '';
        const submitBtn = overlay.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;

        // Si el usuario eligió un archivo y presionó guardar directo, incluirlo automáticamente
        pushCurrentDocIfSelected();

        const fd = new FormData(form);
        const payload = {
          title: fd.get('title'),
          type: fd.get('type'),
          operationType: fd.get('operationType'),
          price: Number(fd.get('price')),
          currency: fd.get('currency'),
          status: fd.get('status'),
          agentId: fd.get('agentId'),
          address: fd.get('address'),
          city: fd.get('city'),
          province: fd.get('province'),
          ownerId: fd.get('ownerId') || null,
          totalArea: fd.get('totalArea') !== '' ? Number(fd.get('totalArea')) : null,
          coveredArea: fd.get('coveredArea') !== '' ? Number(fd.get('coveredArea')) : null,
          rooms: fd.get('rooms') !== '' ? Number(fd.get('rooms')) : null,
          bedrooms: fd.get('bedrooms') !== '' ? Number(fd.get('bedrooms')) : null,
          bathrooms: fd.get('bathrooms') !== '' ? Number(fd.get('bathrooms')) : null,
          garage: form.querySelector('[name="garage"]').checked,
          features: fd.get('features'),
          description: fd.get('description'),
          forceReopen: Boolean(existing && (existing.status === 'vendida' || existing.status === 'alquilada') && fd.get('status') === 'disponible'),
          statusReason: existing && (existing.status === 'vendida' || existing.status === 'alquilada') && fd.get('status') === 'disponible'
            ? 'Reapertura desde edición de propiedad'
            : '',
          expectedVersion: existing?.version,
        };

        try {
          let saved;
          if (existing) {
            const res = await api.put(`/api/properties/${existing.id}`, payload);
            saved = res.item;
          } else {
            const res = await api.post('/api/properties', payload);
            saved = res.item;
            if (fileInput?.files?.length) {
              const mediaFd = new FormData();
              for (const f of fileInput.files) mediaFd.append('files', f);
              await api.upload(`/api/properties/${saved.id}/media`, mediaFd);
            }
          }

          // Subir documentación adjunta a R2 vinculada a la propiedad (y propietario si aplica)
          let uploadedDocs = 0;
          for (const doc of queuedDocs) {
            const docFd = new FormData();
            docFd.append('file', doc.file);
            docFd.append('title', doc.title);
            docFd.append('category', doc.category);
            docFd.append('propertyId', saved.id);
            if (payload.ownerId) docFd.append('clientId', payload.ownerId);
            if (doc.expirationDate) docFd.append('expirationDate', doc.expirationDate);
            await api.upload('/api/documents', docFd);
            uploadedDocs++;
          }

          const docMsg = uploadedDocs ? ` y ${uploadedDocs} documento(s)` : '';
          showToast(
            existing
              ? `Propiedad actualizada${docMsg}`
              : `Propiedad ${saved.code} creada${docMsg}`
          );
          close();
          await onSaved(saved);
        } catch (err) {
          errEl.textContent = err.message;
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    },
  });
}

// === FICHA INDIVIDUAL DE PROPIEDAD (7 PESTAÑAS — cambio instantáneo sin recargar API) ===
async function renderPropertyDetail(container, propertyId, initialTab = 'general') {
  container.innerHTML = `<div class="skeleton" style="height:360px;"></div>`;
  let currentTab = initialTab;

  const loadAndRender = async () => {
    const { item: prop, related } = await api.get(`/api/properties/${propertyId}`);
    const primaryPhoto = (prop.photos || []).find((ph) => ph.isPrimary) || (prop.photos || [])[0] || null;

    const tabs = [
      ['general', 'Información general', 'info'],
      ['multimedia', 'Multimedia', 'image'],
      ['owner', 'Propietario', 'users'],
      ['interested', 'Interesados', 'clients'],
      ['visits', 'Visitas', 'calendar'],
      ['documents', 'Documentación', 'documents'],
      ['history', 'Historial', 'history'],
    ];

    container.innerHTML = `
      <div class="page-header">
        <div class="flex items-center gap-3">
          <a href="#/properties" class="btn btn-secondary btn-icon" title="Volver">${icons.arrowLeft}</a>
          <div>
            <div class="flex items-center gap-2">
              <span class="badge badge-dark font-mono">${esc(prop.code)}</span>
              ${statusBadge(prop.status, LABELS.propertyStatus)}
              <span class="text-xs text-muted">${esc(LABELS.operationType[prop.operationType])}</span>
            </div>
            <h1 style="margin-top:4px;">${esc(prop.title)}</h1>
            <p>${esc(prop.address)}, ${esc(prop.city)}${prop.province ? `, ${esc(prop.province)}` : ''}</p>
          </div>
        </div>
        <div class="flex gap-2">
          ${
            can('properties:write')
              ? `
                <button class="btn btn-secondary" id="detail-status-btn">Cambiar estado</button>
                <button class="btn btn-primary" id="detail-edit-btn">${icons.edit} Editar</button>
              `
              : ''
          }
        </div>
      </div>

      <div class="tabs">
        ${tabs
          .map(
            ([key, label, iconKey]) =>
              `<button class="tab-btn ${currentTab === key ? 'active' : ''}" data-tab="${key}">${icons[iconKey]}<span>${esc(label)}</span></button>`
          )
          .join('')}
      </div>

      <div id="prop-tab-content"></div>
    `;

    const tabsEl = container.querySelector('.tabs');
    const tabRoot = container.querySelector('#prop-tab-content');

    const centerActiveTab = (btn, smooth = true) => {
      if (!tabsEl || !btn) return;
      const prevBtn = btn.previousElementSibling;
      let targetLeft = btn.offsetLeft - (tabsEl.clientWidth - btn.offsetWidth) / 2;
      // Garantizar que si hay una pestaña a la izquierda, se vea cómodamente junto a la activa centrada
      if (prevBtn) {
        const minLeftToShowPrev = Math.max(0, prevBtn.offsetLeft - 12);
        const maxLeftToShowNext = btn.offsetLeft + btn.offsetWidth + 48 - tabsEl.clientWidth;
        targetLeft = Math.max(Math.min(targetLeft, minLeftToShowPrev), maxLeftToShowNext, 0);
      }
      tabsEl.scrollTo({ left: Math.max(0, targetLeft), behavior: smooth ? 'smooth' : 'auto' });
    };

    const showTab = async (tabKey, smoothScroll = true) => {
      currentTab = tabKey;
      let activeBtn = null;
      container.querySelectorAll('[data-tab]').forEach((b) => {
        const isActive = b.dataset.tab === tabKey;
        b.classList.toggle('active', isActive);
        if (isActive) activeBtn = b;
      });
      centerActiveTab(activeBtn, smoothScroll);

      if (tabKey === 'general') renderTabGeneral(tabRoot, prop, primaryPhoto, related, loadAndRender);
      else if (tabKey === 'multimedia') renderTabMultimedia(tabRoot, prop, loadAndRender);
      else if (tabKey === 'owner') await renderTabOwner(tabRoot, prop, related.owner, loadAndRender);
      else if (tabKey === 'interested') await renderTabInterested(tabRoot, prop, related.interested, loadAndRender);
      else if (tabKey === 'visits') await renderTabVisits(tabRoot, prop, related.visits, loadAndRender);
      else if (tabKey === 'documents') renderTabDocuments(tabRoot, prop, related.documents, loadAndRender);
      else if (tabKey === 'history') renderTabHistory(tabRoot, prop, prop.history || [], loadAndRender);
    };

    container.querySelector('#detail-edit-btn')?.addEventListener('click', () => {
      openPropertyFormModal(prop, loadAndRender);
    });
    container.querySelector('#detail-status-btn')?.addEventListener('click', () => {
      openQuickStatusModal(prop, loadAndRender);
    });
    container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => showTab(btn.dataset.tab, true));
    });

    await showTab(currentTab, false);
  };

  await loadAndRender();
}

function renderTabMultimedia(root, prop, reload) {
  const photos = [...(prop.photos || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const videos = prop.videos || [];

  root.innerHTML = `
    ${
      can('properties:write')
        ? `
          <div class="card mb-4">
            <div class="card-body">
              <div class="dropzone" id="media-dropzone">
                <div class="text-muted">${icons.upload}</div>
                <p class="font-semibold mt-2">Subir fotografías o videos</p>
                <p class="text-xs text-muted">JPG, PNG, WebP, AVIF (máx. 10 MB) · MP4, WebM, MOV (máx. 50 MB)</p>
                <input type="file" id="media-file-input" multiple accept="image/*,video/mp4,video/webm,video/quicktime" style="display:none;" />
              </div>
              <div id="pending-upload-box" style="display:none;" class="mt-4">
                <div class="flex items-center justify-between mb-4">
                  <span class="font-semibold text-sm" id="pending-count"></span>
                  <button class="btn btn-primary btn-sm" id="btn-confirm-upload">Subir a R2</button>
                </div>
                <div id="pending-previews" class="media-grid"></div>
              </div>
            </div>
          </div>
        `
        : ''
    }

    <div class="card mb-4">
      <div class="card-header"><h3 class="card-title">Fotografías (${photos.length})</h3></div>
      <div class="card-body">
        ${
          photos.length
            ? `
              <div class="media-grid">
                ${photos
                  .map(
                    (ph, idx) => `
                      <div class="media-thumb-card ${ph.isPrimary ? 'is-primary' : ''}">
                        <img class="media-thumb-img" src="${esc(photoUrl(prop.id, ph.id))}" alt="${esc(ph.filename)}" data-zoom="${esc(photoUrl(prop.id, ph.id))}" />
                        <div class="media-thumb-actions">
                          <div>
                            ${
                              ph.isPrimary
                                ? `<span class="badge badge-dark">Principal</span>`
                                : can('properties:write')
                                ? `<button class="btn btn-ghost btn-sm" data-set-primary="${esc(ph.id)}" title="Marcar como principal">${icons.star} Principal</button>`
                                : ''
                            }
                          </div>
                          ${
                            can('properties:write')
                              ? `
                                <div class="flex gap-2">
                                  ${idx > 0 ? `<button class="btn btn-ghost btn-sm" data-move-left="${esc(ph.id)}" title="Mover a la izquierda">←</button>` : ''}
                                  <button class="btn btn-ghost btn-icon" data-del-media="${esc(ph.id)}" title="Eliminar">${icons.trash}</button>
                                </div>
                              `
                              : ''
                          }
                        </div>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            `
            : `<p class="text-sm text-muted">No hay fotografías cargadas para esta propiedad.</p>`
        }
      </div>
    </div>

    ${
      videos.length
        ? `
          <div class="card">
            <div class="card-header"><h3 class="card-title">Videos (${videos.length})</h3></div>
            <div class="card-body">
              <div class="media-grid">
                ${videos
                  .map(
                    (v) => `
                      <div class="media-thumb-card">
                        <video controls style="width:100%; aspect-ratio:16/9; background:#000;" src="${esc(photoUrl(prop.id, v.id))}"></video>
                        <div class="media-thumb-actions">
                          <span class="text-xs truncate">${esc(v.filename)} (${formatBytes(v.size)})</span>
                          ${can('properties:write') ? `<button class="btn btn-ghost btn-icon" data-del-media="${esc(v.id)}">${icons.trash}</button>` : ''}
                        </div>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            </div>
          </div>
        `
        : ''
    }
  `;

  // Subida múltiple con vista previa antes de guardar
  const dz = root.querySelector('#media-dropzone');
  const input = root.querySelector('#media-file-input');
  let selectedFiles = [];

  const showPending = (files) => {
    selectedFiles = Array.from(files || []);
    const box = root.querySelector('#pending-upload-box');
    const prev = root.querySelector('#pending-previews');
    if (!selectedFiles.length) {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'block';
    root.querySelector('#pending-count').textContent = `${selectedFiles.length} archivo(s) listos para subir`;
    prev.innerHTML = selectedFiles
      .map((f) => {
        const isImg = f.type.startsWith('image/');
        return `
          <div class="media-thumb-card">
            ${isImg ? `<img class="media-thumb-img" src="${URL.createObjectURL(f)}" />` : `<div class="property-placeholder" style="height:120px;">Video</div>`}
            <div class="media-thumb-actions"><span class="text-xs truncate">${esc(f.name)}</span></div>
          </div>
        `;
      })
      .join('');
  };

  dz?.addEventListener('click', () => input.click());
  dz?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  });
  dz?.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz?.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    showPending(e.dataTransfer.files);
  });
  input?.addEventListener('change', () => showPending(input.files));

  root.querySelector('#btn-confirm-upload')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const fd = new FormData();
      for (const f of selectedFiles) fd.append('files', f);
      await api.upload(`/api/properties/${prop.id}/media`, fd);
      showToast('Archivos subidos correctamente');
      await reload();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });

  // Visualización ampliada
  root.querySelectorAll('[data-zoom]').forEach((img) => {
    img.addEventListener('click', () => {
      openModal({
        title: prop.title,
        size: 'modal-lg',
        bodyHtml: `<img src="${esc(img.dataset.zoom)}" style="width:100%; border-radius:8px;" />`,
      });
    });
  });

  // Marcar principal
  root.querySelectorAll('[data-set-primary]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.patch(`/api/properties/${prop.id}/media/${btn.dataset.setPrimary}/primary`, {});
      showToast('Fotografía principal actualizada');
      await reload();
    });
  });

  // Reordenar
  root.querySelectorAll('[data-move-left]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ids = photos.map((p) => p.id);
      const idx = ids.indexOf(btn.dataset.moveLeft);
      if (idx > 0) {
        [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
        await api.put(`/api/properties/${prop.id}/media/reorder`, { order: ids });
        await reload();
      }
    });
  });

  // Eliminar
  root.querySelectorAll('[data-del-media]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar archivo multimedia',
        message: '¿Confirmás eliminar este archivo de la propiedad?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/properties/${prop.id}/media/${btn.dataset.delMedia}`);
      showToast('Archivo eliminado');
      await reload();
    });
  });
}

