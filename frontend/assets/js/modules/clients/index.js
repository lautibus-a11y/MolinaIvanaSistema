import { api } from '../../core/api.js';
import { can } from '../../core/store.js';
import { buildWhatsAppUrl, esc, formatDate, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';

let searchQ = '';
let roleFilter = '';

export async function renderClients(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Clientes</h1>
        <p>Contactos unificados con múltiples roles (propietario, comprador, inquilino, garante)</p>
      </div>
      ${can('clients:write') ? `<button class="btn btn-primary" id="btn-new-client">${icons.plus} Nuevo cliente</button>` : ''}
    </div>

    <div class="toolbar">
      <div class="search-box">
        ${icons.search}
        <input class="form-input" id="cli-search" placeholder="Buscar por nombre, DNI, correo o teléfono..." value="${esc(searchQ)}" />
      </div>
      <select class="form-select" id="cli-role">
        <option value="">Todos los roles</option>
        ${Object.entries(LABELS.clientRole)
          .map(([k, v]) => `<option value="${k}" ${roleFilter === k ? 'selected' : ''}>${esc(v)}</option>`)
          .join('')}
      </select>
    </div>

    <div id="clients-list"></div>
  `;

  const reload = () => loadClients(container);
  let timer;
  container.querySelector('#cli-search').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchQ = e.target.value;
      reload();
    }, 200);
  });
  container.querySelector('#cli-role').addEventListener('change', (e) => {
    roleFilter = e.target.value;
    reload();
  });
  container.querySelector('#btn-new-client')?.addEventListener('click', () => openClientModal(null, reload));

  await reload();
}

async function loadClients(container) {
  const root = container.querySelector('#clients-list');
  const params = new URLSearchParams();
  if (searchQ) params.set('q', searchQ);
  if (roleFilter) params.set('role', roleFilter);

  const { items } = await api.get(`/api/clients?${params.toString()}`);

  if (!items.length) {
    root.innerHTML = emptyState({
      title: 'No hay clientes registrados',
      description: 'Registrá propietarios, compradores, inquilinos y garantes sin duplicar contactos.',
    });
    return;
  }

  root.innerHTML = `
    <div class="card table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Nombre y apellido</th>
            <th>DNI / ID</th>
            <th>Contacto</th>
            <th>Roles</th>
            <th>Registro</th>
            <th style="text-align:right;">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map((c) => {
              const waUrl = buildWhatsAppUrl(c.whatsapp || c.phone, `Hola ${c.fullName}, te contactamos desde la inmobiliaria.`);
              return `
                <tr>
                  <td class="font-semibold">${esc(c.fullName)}</td>
                  <td class="font-mono text-sm">${esc(c.dni || '—')}</td>
                  <td>
                    <div>${esc(c.phone || c.whatsapp || '—')}</div>
                    <div class="text-xs text-muted">${esc(c.email || '')}</div>
                  </td>
                  <td>
                    <div class="flex gap-2" style="flex-wrap:wrap;">
                      ${(c.roles || []).map((r) => `<span class="badge badge-neutral">${esc(LABELS.clientRole[r] || r)}</span>`).join('')}
                    </div>
                  </td>
                  <td class="text-sm text-muted">${formatDate(c.createdAt)}</td>
                  <td style="text-align:right; white-space:nowrap;">
                    ${
                      waUrl
                        ? `<a class="btn btn-whatsapp btn-icon" href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer" title="Enviar WhatsApp Web">${icons.whatsapp}</a>`
                        : ''
                    }
                    <button class="btn btn-ghost btn-sm" data-view-cli="${esc(c.id)}">Ver ficha</button>
                    ${can('clients:write') ? `<button class="btn btn-ghost btn-icon" data-edit-cli="${esc(c.id)}" title="Editar">${icons.edit}</button>` : ''}
                    ${can('clients:delete') ? `<button class="btn btn-ghost btn-icon" data-del-cli="${esc(c.id)}" title="Eliminar">${icons.trash}</button>` : ''}
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  root.querySelectorAll('[data-view-cli]').forEach((b) =>
    b.addEventListener('click', () => openClientDetailModal(b.dataset.viewCli))
  );
  root.querySelectorAll('[data-edit-cli]').forEach((b) =>
    b.addEventListener('click', async () => {
      const { item } = await api.get(`/api/clients/${b.dataset.editCli}`);
      openClientModal(item, () => loadClients(container));
    })
  );
  root.querySelectorAll('[data-del-cli]').forEach((b) =>
    b.addEventListener('click', async () => {
      const cli = items.find((x) => x.id === b.dataset.delCli);
      const ok = await confirmAction({
        title: 'Eliminar cliente',
        message: `¿Confirmás eliminar a "${cli.fullName}"?`,
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      try {
        await api.delete(`/api/clients/${cli.id}`);
        showToast('Cliente eliminado');
        await loadClients(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    })
  );
}

async function openClientDetailModal(clientId) {
  const { item: c, related } = await api.get(`/api/clients/${clientId}`);
  const waUrl = buildWhatsAppUrl(c.whatsapp || c.phone, `Hola ${c.fullName}, te contactamos desde la inmobiliaria.`);
  openModal({
    title: c.fullName,
    size: 'modal-lg',
    bodyHtml: `
      <div class="spec-list mb-4">
        <div class="spec-box"><div class="spec-box-label">DNI / ID</div><div class="spec-box-value">${esc(c.dni || '—')}</div></div>
        <div class="spec-box"><div class="spec-box-label">Teléfono</div><div class="spec-box-value">${esc(c.phone || '—')}</div></div>
        <div class="spec-box"><div class="spec-box-label">WhatsApp</div><div class="spec-box-value">${esc(c.whatsapp || '—')}</div></div>
        <div class="spec-box"><div class="spec-box-label">Correo</div><div class="spec-box-value">${esc(c.email || '—')}</div></div>
      </div>
      <div class="mb-4">
        <div class="text-xs text-muted mb-2">ROLES</div>
        <div class="flex gap-2" style="flex-wrap:wrap;">
          ${(c.roles || []).map((r) => `<span class="badge badge-dark">${esc(LABELS.clientRole[r] || r)}</span>`).join('')}
        </div>
      </div>
      ${c.notes ? `<div class="mb-4"><div class="text-xs text-muted">OBSERVACIONES</div><p class="text-sm mt-1">${esc(c.notes)}</p></div>` : ''}
      <div class="form-section-title">Propiedades como propietario (${related.properties.length})</div>
      ${
        related.properties.length
          ? related.properties
              .map(
                (p) => `
                  <div class="flex items-center justify-between" style="padding:7px 0; border-bottom:1px solid var(--color-gray-border);">
                    <a href="#/properties/${esc(p.id)}" data-close-modal class="font-medium">${esc(p.code)} — ${esc(p.title)}</a>
                    ${statusBadge(p.status, LABELS.propertyStatus)}
                  </div>
                `
              )
              .join('')
          : `<p class="text-sm text-muted">Sin propiedades asociadas.</p>`
      }
      <div class="form-section-title">Operaciones relacionadas (${related.operations.length})</div>
      ${
        related.operations.length
          ? related.operations
              .map(
                (o) => `
                  <div class="flex items-center justify-between" style="padding:7px 0; border-bottom:1px solid var(--color-gray-border);">
                    <span class="font-mono text-sm">${esc(o.code)} · ${esc(o.operationType)}</span>
                    ${statusBadge(o.status, LABELS.operationStatus)}
                  </div>
                `
              )
              .join('')
          : `<p class="text-sm text-muted">Sin operaciones registradas.</p>`
      }
    `,
    footerHtml: `
      ${
        waUrl
          ? `<a class="btn btn-whatsapp" href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer">${icons.whatsapp} WhatsApp Web</a>`
          : ''
      }
      <button class="btn btn-secondary" data-close-modal>Cerrar</button>
    `,
  });
}

export function openClientModal(existing, onSaved, { defaultRoles = ['propietario'] } = {}) {
  const c = existing || { roles: defaultRoles };
  openModal({
    title: existing ? 'Editar cliente' : 'Nuevo cliente',
    bodyHtml: `
      <form id="client-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Nombre y apellido *</label>
            <input class="form-input" name="fullName" required minlength="3" value="${esc(c.fullName || '')}" placeholder="Ej. María González" />
          </div>
          <div class="form-group">
            <label class="form-label">DNI / Identificación *</label>
            <input class="form-input" name="dni" required minlength="6" value="${esc(c.dni || '')}" placeholder="Ej. 32456789" />
          </div>
          <div class="form-group">
            <label class="form-label">Correo electrónico *</label>
            <input class="form-input" name="email" type="email" required pattern="^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$" value="${esc(c.email || '')}" placeholder="nombre@dominio.com" />
          </div>
          <div class="form-group">
            <label class="form-label">Teléfono *</label>
            <input class="form-input" name="phone" type="tel" required minlength="7" value="${esc(c.phone || '')}" placeholder="Ej. +54 11 4567-8900" />
          </div>
          <div class="form-group">
            <label class="form-label">WhatsApp *</label>
            <input class="form-input" name="whatsapp" type="tel" required minlength="7" value="${esc(c.whatsapp || '')}" placeholder="Ej. +54 9 11 4567-8900" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Dirección *</label>
            <input class="form-input" name="address" required minlength="4" value="${esc(c.address || '')}" placeholder="Ej. Av. Rivadavia 14600, Ramos Mejía" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Roles del cliente *</label>
            <div class="checkbox-group">
              ${Object.entries(LABELS.clientRole)
                .map(
                  ([k, label]) => `
                    <label class="checkbox-chip">
                      <input type="checkbox" name="roles" value="${k}" ${(c.roles || []).includes(k) ? 'checked' : ''} />
                      ${esc(label)}
                    </label>
                  `
                )
                .join('')}
            </div>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Observaciones</label>
            <textarea class="form-textarea" name="notes">${esc(c.notes || '')}</textarea>
          </div>
        </div>
        <div id="cli-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="client-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Registrar cliente'}</button>
    `,
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#client-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const roles = Array.from(form.querySelectorAll('input[name="roles"]:checked')).map((el) => el.value);
        const payload = {
          fullName: fd.get('fullName'),
          dni: fd.get('dni'),
          email: fd.get('email'),
          phone: fd.get('phone'),
          whatsapp: fd.get('whatsapp'),
          address: fd.get('address'),
          roles,
          notes: fd.get('notes'),
          expectedVersion: existing?.version,
        };
        try {
          const res = existing
            ? await api.put(`/api/clients/${existing.id}`, payload)
            : await api.post('/api/clients', payload);
          showToast(existing ? 'Cliente actualizado' : 'Cliente registrado');
          close();
          await onSaved(res.item);
        } catch (err) {
          overlay.querySelector('#cli-err').textContent = err.message;
        }
      });
    },
  });
}

