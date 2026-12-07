import { api } from '../../core/api.js';
import { can } from '../../core/store.js';
import { esc, formatDate, formatMoney, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast, statusBadge } from '../../components/ui.js';

export async function renderFinances(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Finanzas</h1>
        <p>Control administrativo de ingresos, egresos, comisiones, honorarios y liquidaciones</p>
      </div>
      ${can('finances:write') ? `<button class="btn btn-primary" id="btn-new-fin">${icons.plus} Nuevo movimiento</button>` : ''}
    </div>

    <div id="fin-kpis" class="kpi-grid"></div>

    <div class="toolbar">
      <select class="form-select" id="fin-type">
        <option value="">Ingresos y egresos</option>
        <option value="ingreso">Ingresos</option>
        <option value="egreso">Egresos</option>
      </select>
      <select class="form-select" id="fin-cat">
        <option value="">Todas las categorías</option>
        ${Object.entries(LABELS.financeCategory).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
      </select>
      <input class="form-input" style="width:auto;" type="date" id="fin-from" title="Desde" />
      <input class="form-input" style="width:auto;" type="date" id="fin-to" title="Hasta" />
    </div>

    <div id="fin-list"></div>
  `;

  const reload = () => loadFinances(container);
  ['#fin-type', '#fin-cat', '#fin-from', '#fin-to'].forEach((sel) =>
    container.querySelector(sel).addEventListener('change', reload)
  );
  container.querySelector('#btn-new-fin')?.addEventListener('click', () => openFinanceModal(null, reload));
  await reload();
}

async function loadFinances(container) {
  const params = new URLSearchParams();
  const type = container.querySelector('#fin-type').value;
  const cat = container.querySelector('#fin-cat').value;
  const from = container.querySelector('#fin-from').value;
  const to = container.querySelector('#fin-to').value;
  if (type) params.set('type', type);
  if (cat) params.set('category', cat);
  if (from) params.set('from', from);
  if (to) params.set('to', to);

  const { items, totalsByCurrency } = await api.get(`/api/finances?${params.toString()}`);

  const currencies = Object.keys(totalsByCurrency || {});
  const kpiRoot = container.querySelector('#fin-kpis');
  kpiRoot.innerHTML = currencies.length
    ? currencies
        .map((cur) => {
          const t = totalsByCurrency[cur];
          return `
            <div class="kpi-card dark">
              <span class="kpi-label">Balance (${cur})</span>
              <span class="kpi-value">${formatMoney(t.balance, cur)}</span>
              <span class="kpi-sub">Ing: ${formatMoney(t.ingresos, cur)} · Egr: ${formatMoney(t.egresos, cur)}</span>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">Comisiones (${cur})</span>
              <span class="kpi-value">${formatMoney(t.comisiones, cur)}</span>
              <span class="kpi-sub">Movimientos confirmados</span>
            </div>
          `;
        })
        .join('')
    : `<div class="kpi-card"><span class="kpi-label">Balance general</span><span class="kpi-value">$ 0</span><span class="kpi-sub">Sin movimientos registrados</span></div>`;

  const listRoot = container.querySelector('#fin-list');
  if (!items.length) {
    listRoot.innerHTML = emptyState({
      title: 'Sin movimientos financieros',
      description: 'Registrá comisiones, honorarios, gastos operativos o liquidaciones.',
    });
    return;
  }

  listRoot.innerHTML = `
    <div class="card table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Tipo</th>
            <th>Categoría</th>
            <th>Descripción</th>
            <th>Monto</th>
            <th>Estado</th>
            <th style="text-align:right;">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map(
              (f) => `
                <tr>
                  <td class="font-mono text-sm">${formatDate(f.date)}</td>
                  <td>${statusBadge(f.type)}</td>
                  <td>${esc(LABELS.financeCategory[f.category] || f.category)}</td>
                  <td class="font-medium">${esc(f.description)}</td>
                  <td class="font-semibold">${formatMoney(f.amount, f.currency)}</td>
                  <td>${statusBadge(f.status)}</td>
                  <td style="text-align:right; white-space:nowrap;">
                    ${can('finances:write') ? `<button class="btn btn-ghost btn-icon" data-edit-fin="${esc(f.id)}">${icons.edit}</button>` : ''}
                    ${can('finances:delete') ? `<button class="btn btn-ghost btn-icon" data-del-fin="${esc(f.id)}">${icons.trash}</button>` : ''}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  listRoot.querySelectorAll('[data-edit-fin]').forEach((b) =>
    b.addEventListener('click', () => {
      const f = items.find((x) => x.id === b.dataset.editFin);
      openFinanceModal(f, () => loadFinances(container));
    })
  );
  listRoot.querySelectorAll('[data-del-fin]').forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar movimiento',
        message: '¿Confirmás eliminar este registro financiero?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/finances/${b.dataset.delFin}`);
      showToast('Movimiento eliminado');
      await loadFinances(container);
    })
  );
}

async function openFinanceModal(existing, onSaved) {
  const opsRes = await api.get('/api/operations').catch(() => ({ items: [] }));
  const f = existing || { type: 'ingreso', category: 'comision', currency: 'USD', date: new Date().toISOString().slice(0, 10), status: 'confirmado' };

  openModal({
    title: existing ? 'Editar movimiento' : 'Nuevo movimiento financiero',
    bodyHtml: `
      <form id="fin-form">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Tipo *</label>
            <select class="form-select" name="type">
              <option value="ingreso" ${f.type === 'ingreso' ? 'selected' : ''}>Ingreso</option>
              <option value="egreso" ${f.type === 'egreso' ? 'selected' : ''}>Egreso</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Categoría *</label>
            <select class="form-select" name="category">
              ${Object.entries(LABELS.financeCategory).map(([k, v]) => `<option value="${k}" ${f.category === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Monto *</label>
            <input class="form-input" name="amount" type="number" min="0.01" step="0.01" required value="${f.amount ?? ''}" />
          </div>
          <div class="form-group">
            <label class="form-label">Moneda</label>
            <select class="form-select" name="currency">
              ${['USD', 'ARS', 'EUR'].map((c) => `<option value="${c}" ${f.currency === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Fecha *</label>
            <input class="form-input" name="date" type="date" required value="${esc(f.date || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Estado</label>
            <select class="form-select" name="status">
              <option value="confirmado" ${f.status === 'confirmado' ? 'selected' : ''}>Confirmado</option>
              <option value="pendiente" ${f.status === 'pendiente' ? 'selected' : ''}>Pendiente</option>
              <option value="anulado" ${f.status === 'anulado' ? 'selected' : ''}>Anulado</option>
            </select>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Operación asociada (opcional)</label>
            <select class="form-select" name="operationId">
              <option value="">Ninguna</option>
              ${(opsRes.items || []).map((o) => `<option value="${esc(o.id)}" ${f.operationId === o.id ? 'selected' : ''}>${esc(o.code)} (${esc(o.operationType)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Descripción *</label>
            <input class="form-input" name="description" required value="${esc(f.description || '')}" placeholder="Ej. Comisión por venta OP-0001" />
          </div>
        </div>
        <div id="fin-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="fin-form" class="btn btn-primary">${existing ? 'Guardar cambios' : 'Registrar movimiento'}</button>
    `,
    onMount: (overlay, close) => {
      overlay.querySelector('#fin-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          type: fd.get('type'),
          category: fd.get('category'),
          amount: Number(fd.get('amount')),
          currency: fd.get('currency'),
          date: fd.get('date'),
          status: fd.get('status'),
          operationId: fd.get('operationId') || null,
          description: fd.get('description'),
          expectedVersion: existing?.version,
        };
        try {
          if (existing) await api.put(`/api/finances/${existing.id}`, payload);
          else await api.post('/api/finances', payload);
          showToast(existing ? 'Movimiento actualizado' : 'Movimiento registrado');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#fin-err').textContent = err.message;
        }
      });
    },
  });
}

