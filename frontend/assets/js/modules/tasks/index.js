import { api } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { esc, formatDate, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';

export async function renderTasks(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Tareas</h1>
        <p>Seguimiento operativo interno con prioridades, responsables y vencimientos</p>
      </div>
      ${can('tasks:write') ? `<button class="btn btn-primary" id="btn-new-task">${icons.plus} Nueva tarea</button>` : ''}
    </div>

    <div class="toolbar">
      <select class="form-select" id="tsk-status">
        <option value="">Todos los estados</option>
        ${Object.entries(LABELS.taskStatus).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
      </select>
      <select class="form-select" id="tsk-priority">
        <option value="">Todas las prioridades</option>
        ${Object.entries(LABELS.taskPriority).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
      </select>
    </div>

    <div id="tasks-list"></div>
  `;

  const reload = () => loadTasks(container);
  container.querySelector('#tsk-status').addEventListener('change', reload);
  container.querySelector('#tsk-priority').addEventListener('change', reload);
  container.querySelector('#btn-new-task')?.addEventListener('click', () => openTaskModal(null, reload));
  await reload();
}

async function loadTasks(container) {
  const root = container.querySelector('#tasks-list');
  const status = container.querySelector('#tsk-status').value;
  const priority = container.querySelector('#tsk-priority').value;
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (priority) params.set('priority', priority);

  const [{ items }, usersRes] = await Promise.all([
    api.get(`/api/tasks?${params.toString()}`),
    api.get('/api/users').catch(() => ({ items: [] })),
  ]);
  const userMap = new Map((usersRes.items || []).map((u) => [u.id, u]));

  if (!items.length) {
    root.innerHTML = emptyState({
      title: 'No hay tareas pendientes',
      description: 'Creá tareas para coordinar trámites, documentación o seguimientos.',
    });
    return;
  }

  root.innerHTML = `
    <div class="card table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Tarea</th>
            <th>Responsable</th>
            <th>Vencimiento</th>
            <th>Prioridad</th>
            <th>Estado</th>
            <th style="text-align:right;">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map(
              (t) => `
                <tr>
                  <td>
                    <div class="font-semibold">${esc(t.title)}</div>
                    ${t.description ? `<div class="text-xs text-muted">${esc(t.description.slice(0, 80))}</div>` : ''}
                  </td>
                  <td class="text-sm">${esc(userMap.get(t.assigneeId)?.fullName || '—')}</td>
                  <td class="font-mono text-sm">${formatDate(t.dueDate)}</td>
                  <td>${statusBadge(t.priority, LABELS.taskPriority)}</td>
                  <td>${statusBadge(t.status, LABELS.taskStatus)}</td>
                  <td style="text-align:right; white-space:nowrap;">
                    ${
                      can('tasks:write') && t.status !== 'completada'
                        ? `<button class="btn btn-secondary btn-sm" data-done-tsk="${esc(t.id)}">Completar</button>`
                        : ''
                    }
                    ${can('tasks:write') ? `<button class="btn btn-ghost btn-icon" data-edit-tsk="${esc(t.id)}">${icons.edit}</button>` : ''}
                    ${can('tasks:delete') ? `<button class="btn btn-ghost btn-icon" data-del-tsk="${esc(t.id)}">${icons.trash}</button>` : ''}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  root.querySelectorAll('[data-done-tsk]').forEach((b) =>
    b.addEventListener('click', async () => {
      const t = items.find((x) => x.id === b.dataset.doneTsk);
      await api.put(`/api/tasks/${t.id}`, { status: 'completada', expectedVersion: t.version });
      showToast('Tarea completada');
      await loadTasks(container);
    })
  );
  root.querySelectorAll('[data-edit-tsk]').forEach((b) =>
    b.addEventListener('click', () => {
      const t = items.find((x) => x.id === b.dataset.editTsk);
      openTaskModal(t, () => loadTasks(container));
    })
  );
  root.querySelectorAll('[data-del-tsk]').forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar tarea',
        message: '¿Confirmás eliminar esta tarea?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/tasks/${b.dataset.delTsk}`);
      showToast('Tarea eliminada');
      await loadTasks(container);
    })
  );
}

async function openTaskModal(existing, onSaved) {
  const usersRes = await api.get('/api/users').catch(() => ({ items: [] }));
  const t = existing || { priority: 'media', status: 'pendiente' };

  openModal({
    title: existing ? 'Editar tarea' : 'Nueva tarea',
    bodyHtml: `
      <form id="task-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Título *</label>
            <input class="form-input" name="title" required value="${esc(t.title || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Responsable</label>
            <select class="form-select" name="assigneeId">
              ${(usersRes.items || []).map((u) => `<option value="${esc(u.id)}" ${(t.assigneeId || store.user?.id) === u.id ? 'selected' : ''}>${esc(u.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Fecha de vencimiento</label>
            <input class="form-input" name="dueDate" type="date" value="${esc(t.dueDate || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Prioridad</label>
            <select class="form-select" name="priority">
              ${Object.entries(LABELS.taskPriority).map(([k, v]) => `<option value="${k}" ${t.priority === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Estado</label>
            <select class="form-select" name="status">
              ${Object.entries(LABELS.taskStatus).map(([k, v]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Descripción</label>
            <textarea class="form-textarea" name="description">${esc(t.description || '')}</textarea>
          </div>
        </div>
        <div id="tsk-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="task-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Crear tarea'}</button>
    `,
    onMount: (overlay, close) => {
      overlay.querySelector('#task-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          title: fd.get('title'),
          assigneeId: fd.get('assigneeId'),
          dueDate: fd.get('dueDate') || null,
          priority: fd.get('priority'),
          status: fd.get('status'),
          description: fd.get('description'),
          expectedVersion: existing?.version,
        };
        try {
          if (existing) await api.put(`/api/tasks/${existing.id}`, payload);
          else await api.post('/api/tasks', payload);
          showToast(existing ? 'Tarea actualizada' : 'Tarea creada');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#tsk-err').textContent = err.message;
        }
      });
    },
  });
}

