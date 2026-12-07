import { api, getApiUrl } from '../../core/api.js';
import { can } from '../../core/store.js';
import { esc, formatBytes, formatDate, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast } from '../../components/ui.js';

export async function renderDocuments(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Documentación</h1>
        <p>Archivo digital en Cloudflare R2 vinculado a propiedades, clientes y operaciones</p>
      </div>
      ${can('documents:write') ? `<button class="btn btn-primary" id="btn-new-doc">${icons.upload} Subir documento</button>` : ''}
    </div>

    <div class="toolbar">
      <div class="search-box">
        ${icons.search}
        <input class="form-input" id="doc-search" placeholder="Buscar por título o nombre de archivo..." />
      </div>
      <select class="form-select" id="doc-cat">
        <option value="">Todas las categorías</option>
        ${Object.entries(LABELS.docCategory).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
      </select>
    </div>

    <div id="doc-list"></div>
  `;

  const reload = () => loadDocuments(container);
  container.querySelector('#doc-search').addEventListener('input', reload);
  container.querySelector('#doc-cat').addEventListener('change', reload);
  container.querySelector('#btn-new-doc')?.addEventListener('click', () => openDocumentModal(reload));
  await reload();
}

async function loadDocuments(container) {
  const root = container.querySelector('#doc-list');
  const q = container.querySelector('#doc-search').value;
  const category = container.querySelector('#doc-cat').value;
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (category) params.set('category', category);

  const [{ items }, propsRes, clientsRes] = await Promise.all([
    api.get(`/api/documents?${params.toString()}`),
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
    api.get('/api/clients').catch(() => ({ items: [] })),
  ]);

  const propMap = new Map((propsRes.items || []).map((p) => [p.id, p]));
  const cliMap = new Map((clientsRes.items || []).map((c) => [c.id, c]));

  if (!items.length) {
    root.innerHTML = emptyState({
      title: 'Sin documentos almacenados',
      description: 'Subí escrituras, contratos, reservas, planos o DNI para mantener todo organizado.',
    });
    return;
  }

  root.innerHTML = `
    <div class="card table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>Documento</th>
            <th>Categoría</th>
            <th>Asociado a</th>
            <th>Vencimiento</th>
            <th>Tamaño</th>
            <th style="text-align:right;">Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map((d) => {
              const assoc = [];
              if (d.propertyId && propMap.get(d.propertyId)) assoc.push(propMap.get(d.propertyId).code);
              if (d.clientId && cliMap.get(d.clientId)) assoc.push(cliMap.get(d.clientId).fullName);
              return `
                <tr>
                  <td>
                    <div class="font-semibold">${esc(d.title)}</div>
                    <div class="text-xs text-muted">${esc(d.filename)}</div>
                  </td>
                  <td><span class="badge badge-neutral">${esc(LABELS.docCategory[d.category] || d.category)}</span></td>
                  <td class="text-sm">${esc(assoc.join(' · ') || 'General')}</td>
                  <td class="font-mono text-sm">${formatDate(d.expirationDate)}</td>
                  <td class="text-sm text-muted">${formatBytes(d.size)}</td>
                  <td style="text-align:right; white-space:nowrap;">
                    <a class="btn btn-secondary btn-sm" href="${esc(getApiUrl(`/api/documents/${d.id}/download`))}" target="_blank">${icons.download} Descargar</a>
                    ${can('documents:delete') ? `<button class="btn btn-ghost btn-icon" data-del-doc="${esc(d.id)}">${icons.trash}</button>` : ''}
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  root.querySelectorAll('[data-del-doc]').forEach((b) =>
    b.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Eliminar documento',
        message: '¿Confirmás eliminar este archivo permanentemente de R2?',
        confirmLabel: 'Eliminar',
      });
      if (!ok) return;
      await api.delete(`/api/documents/${b.dataset.delDoc}`);
      showToast('Documento eliminado');
      await loadDocuments(container);
    })
  );
}

async function openDocumentModal(onSaved) {
  const [propsRes, clientsRes, opsRes] = await Promise.all([
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/operations').catch(() => ({ items: [] })),
  ]);

  openModal({
    title: 'Subir documento a R2',
    bodyHtml: `
      <form id="doc-form">
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label">Archivo (PDF, imagen, Word, Excel — máx. 15 MB) *</label>
            <input class="form-input" type="file" name="file" required style="padding-top:6px;" />
          </div>
          <div class="form-group span-2">
            <label class="form-label">Título del documento *</label>
            <input class="form-input" name="title" required placeholder="Ej. Contrato de locación firmado" />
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
          <div class="form-group">
            <label class="form-label">Propiedad</label>
            <select class="form-select" name="propertyId">
              <option value="">Ninguna</option>
              ${(propsRes.items || []).map((p) => `<option value="${esc(p.id)}">${esc(p.code)} — ${esc(p.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Cliente</label>
            <select class="form-select" name="clientId">
              <option value="">Ninguno</option>
              ${(clientsRes.items || []).map((c) => `<option value="${esc(c.id)}">${esc(c.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group span-2">
            <label class="form-label">Operación</label>
            <select class="form-select" name="operationId">
              <option value="">Ninguna</option>
              ${(opsRes.items || []).map((o) => `<option value="${esc(o.id)}">${esc(o.code)} (${esc(o.operationType)})</option>`).join('')}
            </select>
          </div>
        </div>
        <div id="doc-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="doc-form" class="btn btn-primary">Subir archivo</button>
    `,
    onMount: (overlay, close) => {
      overlay.querySelector('#doc-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api.upload('/api/documents', fd);
          showToast('Documento subido correctamente');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#doc-err').textContent = err.message;
        }
      });
    },
  });
}

