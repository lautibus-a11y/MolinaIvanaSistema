import { api } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { esc, formatDateTime } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, openModal, showToast, statusBadge } from '../../components/ui.js';

export async function renderSettings(container, initialTab = 'agency') {
  container.innerHTML = `<div class="skeleton" style="height:260px;"></div>`;

  const [usersRes, settingsRes] = await Promise.all([
    api.get('/api/users').catch(() => ({ items: [] })),
    api.get('/api/settings').catch(() => null),
  ]);

  const users = usersRes.items || [];
  const tabs = [
    ['users', 'Usuarios'],
    ['permissions', 'Roles y permisos'],
    ['agency', 'Datos de la inmobiliaria'],
    ['backups', 'Respaldos y auditoría'],
  ];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Configuración</h1>
        <p>Administración de usuarios, permisos por rol, datos institucionales y copias de seguridad en R2</p>
      </div>
    </div>

    <div class="tabs">
      ${tabs
        .map(
          ([k, l]) => `<button class="tab-btn ${initialTab === k ? 'active' : ''}" data-set-tab="${k}">${esc(l)}</button>`
        )
        .join('')}
    </div>

    <div id="settings-body"></div>
  `;

  container.querySelectorAll('[data-set-tab]').forEach((b) =>
    b.addEventListener('click', () => renderSettings(container, b.dataset.setTab))
  );

  const body = container.querySelector('#settings-body');
  if (initialTab === 'users') renderUsersTab(body, users, settingsRes?.roles, () => renderSettings(container, 'users'));
  else if (initialTab === 'permissions') renderRolesTab(body, settingsRes, () => renderSettings(container, 'permissions'));
  else if (initialTab === 'agency') renderAgencyTab(body, settingsRes?.agency);
  else renderBackupsTab(body, settingsRes, () => renderSettings(container, 'backups'));
}

function renderUsersTab(root, users, roles, reload) {
  root.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Usuarios del sistema (${users.length})</h2>
        ${can('users:write') ? `<button class="btn btn-primary btn-sm" id="btn-new-user">${icons.plus} Nuevo usuario</button>` : ''}
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th style="text-align:right;">Acciones</th></tr></thead>
          <tbody>
            ${users
              .map(
                (u) => `
                  <tr>
                    <td class="font-semibold">${esc(u.fullName)}</td>
                    <td class="text-sm">${esc(u.email)}</td>
                    <td><span class="badge badge-neutral">${esc(roles?.[u.role]?.name || u.role)}</span></td>
                    <td>${statusBadge(u.active !== false ? 'activo' : 'descartado')}</td>
                    <td style="text-align:right;">
                      ${can('users:write') ? `<button class="btn btn-ghost btn-icon" data-edit-u="${esc(u.id)}">${icons.edit}</button>` : ''}
                      ${can('users:delete') && u.id !== store.user?.id ? `<button class="btn btn-ghost btn-icon" data-del-u="${esc(u.id)}">${icons.trash}</button>` : ''}
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  root.querySelector('#btn-new-user')?.addEventListener('click', () => openUserModal(null, roles, reload));
  root.querySelectorAll('[data-edit-u]').forEach((b) =>
    b.addEventListener('click', () => {
      const u = users.find((x) => x.id === b.dataset.editU);
      openUserModal(u, roles, reload);
    })
  );
  root.querySelectorAll('[data-del-u]').forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar usuario',
        message: '¿Confirmás eliminar este usuario del sistema?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      try {
        await api.delete(`/api/users/${b.dataset.delU}`);
        showToast('Usuario eliminado');
        await reload();
      } catch (err) {
        showToast(err.message, 'error');
      }
    })
  );
}

function openUserModal(existing, roles, onSaved) {
  const u = existing || { role: 'agente', active: true };
  const roleEntries = Object.entries(roles || { admin: { name: 'Administrador' }, gerente: { name: 'Gerente' }, agente: { name: 'Agente' }, administrativo: { name: 'Administrativo' } });

  openModal({
    title: existing ? 'Editar usuario' : 'Nuevo usuario',
    size: 'modal-sm',
    bodyHtml: `
      <form id="user-form" class="flex" style="flex-direction:column; gap:12px;">
        <div class="form-group">
          <label class="form-label">Nombre y apellido *</label>
          <input class="form-input" name="fullName" required value="${esc(u.fullName || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Correo electrónico *</label>
          <input class="form-input" name="email" type="email" required value="${esc(u.email || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">${existing ? 'Nueva contraseña (opcional)' : 'Contraseña *'}</label>
          <input class="form-input" name="password" type="password" ${existing ? '' : 'required'} minlength="8" placeholder="Mínimo 8 caracteres" />
        </div>
        <div class="form-group">
          <label class="form-label">Rol</label>
          <select class="form-select" name="role">
            ${roleEntries.map(([k, d]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${esc(d.name || k)}</option>`).join('')}
          </select>
        </div>
        <label class="checkbox-chip">
          <input type="checkbox" name="active" ${u.active !== false ? 'checked' : ''} /> Usuario activo
        </label>
        <div id="usr-err" class="form-error"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="user-form" class="btn btn-primary">${existing ? 'Guardar' : 'Crear usuario'}</button>
    `,
    onMount: (overlay, close) => {
      const form = overlay.querySelector('#user-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const payload = {
          fullName: fd.get('fullName'),
          email: fd.get('email'),
          role: fd.get('role'),
          active: form.querySelector('[name="active"]').checked,
        };
        if (fd.get('password')) payload.password = fd.get('password');
        try {
          if (existing) await api.put(`/api/users/${existing.id}`, payload);
          else await api.post('/api/users', payload);
          showToast(existing ? 'Usuario actualizado' : 'Usuario creado');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#usr-err').textContent = err.message;
        }
      });
    },
  });
}

function renderRolesTab(root, settingsRes, reload) {
  if (!settingsRes?.roles) {
    root.innerHTML = `<p class="text-sm text-muted">No tenés permisos para administrar roles.</p>`;
    return;
  }
  const roles = settingsRes.roles;
  const modules = settingsRes.modules || [];

  root.innerHTML = `
    <div class="flex" style="flex-direction:column; gap:16px;">
      ${Object.entries(roles)
        .map(
          ([key, def]) => `
            <div class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">${esc(def.name)} <span class="font-mono text-xs text-muted">(${esc(key)})</span></h3>
                  <p class="text-xs text-muted">${esc(def.description || '')}</p>
                </div>
                ${key === 'admin' ? `<span class="badge badge-dark">Acceso total (*)</span>` : ''}
              </div>
              ${
                key !== 'admin'
                  ? `
                    <div class="card-body">
                      <div class="checkbox-group" data-role-box="${esc(key)}">
                        ${modules
                          .flatMap((m) => [`${m}:read`, `${m}:write`, `${m}:delete`])
                          .map((perm) => {
                            const checked = def.permissions.includes(perm) || def.permissions.includes(`${perm.split(':')[0]}:*`);
                            return `
                              <label class="checkbox-chip">
                                <input type="checkbox" value="${perm}" ${checked ? 'checked' : ''} ${!can('settings:write') ? 'disabled' : ''} />
                                <span class="font-mono text-xs">${perm}</span>
                              </label>
                            `;
                          })
                          .join('')}
                      </div>
                    </div>
                  `
                  : ''
              }
            </div>
          `
        )
        .join('')}
      ${
        can('settings:write')
          ? `<div style="text-align:right;"><button class="btn btn-primary" id="btn-save-roles">Guardar matriz de permisos</button></div>`
          : ''
      }
    </div>
  `;

  root.querySelector('#btn-save-roles')?.addEventListener('click', async () => {
    const nextRoles = structuredClone(roles);
    root.querySelectorAll('[data-role-box]').forEach((box) => {
      const rk = box.dataset.roleBox;
      nextRoles[rk].permissions = Array.from(box.querySelectorAll('input:checked')).map((i) => i.value);
    });
    await api.put('/api/settings/roles', { roles: nextRoles });
    showToast('Permisos actualizados');
    await reload();
  });
}

function renderAgencyTab(root, agency) {
  if (!agency) {
    root.innerHTML = `<p class="text-sm text-muted">No tenés permisos para ver esta sección.</p>`;
    return;
  }
  root.innerHTML = `
    <div class="card">
      <div class="card-header"><h2 class="card-title">Datos de la inmobiliaria</h2></div>
      <div class="card-body">
        <form id="agency-form">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Nombre comercial *</label>
              <input class="form-input" name="name" required value="${esc(agency.name || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Razón social</label>
              <input class="form-input" name="legalName" value="${esc(agency.legalName || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">CUIT / Identificación fiscal</label>
              <input class="form-input" name="cuit" value="${esc(agency.cuit || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Teléfono</label>
              <input class="form-input" name="phone" value="${esc(agency.phone || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Correo electrónico</label>
              <input class="form-input" name="email" value="${esc(agency.email || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Dirección</label>
              <input class="form-input" name="address" value="${esc(agency.address || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Moneda por defecto</label>
              <select class="form-select" name="currencyDefault">
                ${['USD', 'ARS', 'EUR'].map((c) => `<option value="${c}" ${agency.currencyDefault === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Comisión por defecto (%)</label>
              <input class="form-input" name="commissionDefaultPercent" type="number" step="0.5" value="${agency.commissionDefaultPercent ?? 3}" />
            </div>
          </div>
          ${can('settings:write') ? `<div class="mt-4" style="text-align:right;"><button type="submit" class="btn btn-primary">Guardar configuración</button></div>` : ''}
        </form>
      </div>
    </div>
  `;

  root.querySelector('#agency-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await api.put('/api/settings/agency', {
      ...Object.fromEntries(fd.entries()),
      commissionDefaultPercent: Number(fd.get('commissionDefaultPercent')),
    });
    store.agency = res.agency;
    showToast('Datos de la inmobiliaria guardados');
  });
}

function renderBackupsTab(root, settingsRes, reload) {
  if (!settingsRes) {
    root.innerHTML = `<p class="text-sm text-muted">No tenés permisos para administrar respaldos.</p>`;
    return;
  }
  const backups = settingsRes.backups || [];
  const audit = settingsRes.audit || [];

  root.innerHTML = `
    <div class="dashboard-grid">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Copias de seguridad en R2</h2>
          ${can('settings:write') ? `<button class="btn btn-primary btn-sm" id="btn-create-bkp">Crear backup ahora</button>` : ''}
        </div>
        <div class="card-body">
          ${
            backups.length
              ? backups
                  .map(
                    (b) => `
                      <div class="flex justify-between items-center" style="padding:9px 0; border-bottom:1px solid var(--color-gray-border);">
                        <span class="font-mono text-xs truncate">${esc(b.key)}</span>
                        ${can('settings:write') ? `<button class="btn btn-secondary btn-sm" data-restore-bkp="${esc(b.key)}">Restaurar</button>` : ''}
                      </div>
                    `
                  )
                  .join('')
              : `<p class="text-sm text-muted">Todavía no hay copias de seguridad creadas.</p>`
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Registro de auditoría</h2></div>
        <div class="card-body" style="max-height:420px; overflow-y:auto;">
          ${audit
            .map(
              (a) => `
                <div style="padding:8px 0; border-bottom:1px solid var(--color-gray-border);">
                  <div class="flex justify-between">
                    <span class="font-medium text-sm">${esc(a.detail || `${a.action} ${a.entity}`)}</span>
                    <span class="text-xs text-muted font-mono">${formatDateTime(a.date)}</span>
                  </div>
                  <div class="text-xs text-muted">${esc(a.userName)} · ${esc(a.entity)}</div>
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-create-bkp')?.addEventListener('click', async () => {
    await api.post('/api/settings/backups', {});
    showToast('Copia de seguridad creada en R2');
    await reload();
  });

  root.querySelectorAll('[data-restore-bkp]').forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Restaurar copia de seguridad',
        message: `¿Confirmás restaurar los datos desde "${b.dataset.restoreBkp}"? Los registros actuales serán reemplazados.`,
        confirmLabel: 'Restaurar',
      });
      if (!ok) return;
      await api.post('/api/settings/backups/restore', { key: b.dataset.restoreBkp });
      showToast('Backup restaurado correctamente');
      await reload();
    })
  );
}

