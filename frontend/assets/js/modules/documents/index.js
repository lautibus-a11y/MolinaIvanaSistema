import { api, getApiUrl } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { esc, formatBytes, formatDate, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { confirmAction, emptyState, openModal, showToast } from '../../components/ui.js';

export async function renderDocuments(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Documentación</h1>
        <p>Creá documentos con editor integrado o subí archivos a Cloudflare R2 con previsualización</p>
      </div>
      ${
        can('documents:write')
          ? `
            <div class="flex gap-2">
              <button class="btn btn-secondary" id="btn-create-doc">${icons.edit} Crear documento</button>
              <button class="btn btn-primary" id="btn-new-doc">${icons.upload} Subir archivo</button>
            </div>
          `
          : ''
      }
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
  container.querySelector('#btn-new-doc')?.addEventListener('click', () => openDocumentUploadModal(reload));
  container.querySelector('#btn-create-doc')?.addEventListener('click', () => openWordEditorModal(null, reload));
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
      description: 'Creá un documento desde el editor o subí escrituras, contratos, reservas o planos.',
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
              const isEditableHtml = d.mimeType === 'text/html';
              return `
                <tr>
                  <td>
                    <div class="font-semibold">${esc(d.title)}</div>
                    <div class="text-xs text-muted">${esc(d.filename)} ${isEditableHtml ? '· Editado en sistema' : ''}</div>
                  </td>
                  <td><span class="badge badge-neutral">${esc(LABELS.docCategory[d.category] || d.category)}</span></td>
                  <td class="text-sm">${esc(assoc.join(' · ') || 'General')}</td>
                  <td class="font-mono text-sm">${formatDate(d.expirationDate)}</td>
                  <td class="text-sm text-muted">${formatBytes(d.size)}</td>
                  <td style="text-align:right; white-space:nowrap;">
                    <button class="btn btn-secondary btn-sm" data-preview-doc="${esc(d.id)}">${icons.eye} Ver</button>
                    ${isEditableHtml && can('documents:write') ? `<button class="btn btn-ghost btn-icon" data-edit-doc="${esc(d.id)}" title="Editar documento">${icons.edit}</button>` : ''}
                    <a class="btn btn-ghost btn-icon" href="${esc(getApiUrl(`/api/documents/${d.id}/download`))}" target="_blank" title="Descargar">${icons.download}</a>
                    ${can('documents:delete') ? `<button class="btn btn-ghost btn-icon" data-del-doc="${esc(d.id)}" title="Eliminar">${icons.trash}</button>` : ''}
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  root.querySelectorAll('[data-preview-doc]').forEach((b) =>
    b.addEventListener('click', () => {
      const doc = items.find((x) => x.id === b.dataset.previewDoc);
      openDocumentPreviewModal(doc, () => loadDocuments(container));
    })
  );

  root.querySelectorAll('[data-edit-doc]').forEach((b) =>
    b.addEventListener('click', () => {
      const doc = items.find((x) => x.id === b.dataset.editDoc);
      openWordEditorModal(doc, () => loadDocuments(container));
    })
  );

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

/**
 * Previsualización universal de documentos (imágenes, PDF, HTML/editor, TXT y archivos Office).
 */
export async function openDocumentPreviewModal(doc, onUpdated = null) {
  const previewUrl = getApiUrl(`/api/documents/${doc.id}/preview`);
  const downloadUrl = getApiUrl(`/api/documents/${doc.id}/download`);
  const mime = doc.mimeType || '';

  let bodyHtml = '';
  if (mime.startsWith('image/')) {
    bodyHtml = `<div style="text-align:center;"><img src="${esc(previewUrl)}" alt="${esc(doc.title)}" style="max-height:70vh; margin:0 auto; border-radius:8px;" /></div>`;
  } else if (mime === 'application/pdf' || mime === 'text/html') {
    bodyHtml = `<iframe id="doc-preview-iframe" class="doc-preview-frame" src="${esc(previewUrl)}" title="${esc(doc.title)}"></iframe>`;
  } else if (mime === 'text/plain') {
    bodyHtml = `<pre id="doc-txt-preview" style="white-space:pre-wrap; background:#FAFAFA; padding:16px; border:1px solid var(--color-gray-border); border-radius:8px; max-height:65vh; overflow:auto; font-size:13px;">Cargando vista previa...</pre>`;
  } else {
    bodyHtml = `
      <div class="empty-state">
        <div class="text-muted">${icons.documents}</div>
        <h3>${esc(doc.title)}</h3>
        <p>${esc(doc.filename)} (${formatBytes(doc.size)}) — Este formato de Office no se renderiza directo en el navegador; descargalo para abrirlo.</p>
        <a class="btn btn-primary" href="${esc(downloadUrl)}" target="_blank">${icons.download} Descargar archivo</a>
      </div>
    `;
  }

  openModal({
    title: doc.title,
    size: 'modal-lg',
    bodyHtml,
    footerHtml: `
      ${mime === 'text/html' && can('documents:write') && onUpdated ? `<button type="button" class="btn btn-secondary" id="btn-prev-edit">${icons.edit} Editar</button>` : ''}
      ${mime === 'text/html' ? `<button type="button" class="btn btn-secondary" id="btn-prev-print">Imprimir / PDF</button>` : ''}
      <a class="btn btn-primary" href="${esc(downloadUrl)}" target="_blank">${icons.download} Descargar</a>
      <button type="button" class="btn btn-secondary" data-close-modal>Cerrar</button>
    `,
    onMount: async (overlay, close) => {
      if (mime === 'text/plain') {
        try {
          const res = await fetch(previewUrl, { credentials: 'include' });
          overlay.querySelector('#doc-txt-preview').textContent = await res.text();
        } catch {
          overlay.querySelector('#doc-txt-preview').textContent = 'No se pudo cargar el contenido.';
        }
      }
      overlay.querySelector('#btn-prev-print')?.addEventListener('click', () => {
        const iframe = overlay.querySelector('#doc-preview-iframe');
        if (iframe?.contentWindow) iframe.contentWindow.print();
      });
      overlay.querySelector('#btn-prev-edit')?.addEventListener('click', () => {
        close();
        openWordEditorModal(doc, onUpdated);
      });
    },
  });
}

function buildStandaloneHtmlDocument(title, innerHtml) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${esc(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #141414; max-width: 780px; margin: 32px auto; padding: 0 24px; line-height: 1.65; font-size: 14.5px; }
    h1 { font-size: 22px; margin-bottom: 12px; border-bottom: 1px solid #E5E5E5; padding-bottom: 8px; }
    h2 { font-size: 17px; margin-top: 20px; }
    hr { border: none; border-top: 1px solid #E5E5E5; margin: 18px 0; }
    @media print { body { margin: 0; max-width: none; } }
  </style>
</head>
<body>${innerHtml}</body>
</html>`;
}

/**
 * Editor de documentos tipo Word (HTML5 contenteditable) persistido en Cloudflare R2.
 */
async function openWordEditorModal(existingDoc, onSaved) {
  const [propsRes, clientsRes, opsRes] = await Promise.all([
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/operations').catch(() => ({ items: [] })),
  ]);

  let initialHtml = `<h1>${esc(store.agency?.name || 'Documento Inmobiliario')}</h1><p>Escribí aquí el contenido del contrato, reserva, recibo o informe...</p>`;
  if (existingDoc) {
    try {
      const res = await fetch(getApiUrl(`/api/documents/${existingDoc.id}/preview`), { credentials: 'include' });
      const raw = await res.text();
      const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      initialHtml = bodyMatch ? bodyMatch[1] : raw;
    } catch {}
  }

  const d = existingDoc || { category: 'contrato' };

  openModal({
    title: existingDoc ? `Editar documento — ${existingDoc.title}` : 'Crear documento',
    size: 'modal-lg',
    bodyHtml: `
      <form id="word-doc-form">
        <div class="form-grid mb-4">
          <div class="form-group">
            <label class="form-label">Título del documento *</label>
            <input class="form-input" name="title" required value="${esc(d.title || '')}" placeholder="Ej. Boleto de reserva PROP-0001" />
          </div>
          <div class="form-group">
            <label class="form-label">Categoría</label>
            <select class="form-select" name="category">
              ${Object.entries(LABELS.docCategory).map(([k, v]) => `<option value="${k}" ${d.category === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Propiedad</label>
            <select class="form-select" name="propertyId">
              <option value="">Ninguna</option>
              ${(propsRes.items || []).map((p) => `<option value="${esc(p.id)}" ${d.propertyId === p.id ? 'selected' : ''}>${esc(p.code)} — ${esc(p.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Cliente</label>
            <select class="form-select" name="clientId">
              <option value="">Ninguno</option>
              ${(clientsRes.items || []).map((c) => `<option value="${esc(c.id)}" ${d.clientId === c.id ? 'selected' : ''}>${esc(c.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Operación</label>
            <select class="form-select" name="operationId">
              <option value="">Ninguna</option>
              ${(opsRes.items || []).map((o) => `<option value="${esc(o.id)}" ${d.operationId === o.id ? 'selected' : ''}>${esc(o.code)} (${esc(o.operationType)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Fecha de vencimiento</label>
            <input class="form-input" type="date" name="expirationDate" value="${esc(d.expirationDate || '')}" />
          </div>
        </div>

        <div class="doc-editor-toolbar" role="toolbar" aria-label="Formato de texto">
          <button type="button" class="doc-tool-btn" data-cmd="bold" title="Negrita"><b>B</b></button>
          <button type="button" class="doc-tool-btn" data-cmd="italic" title="Cursiva"><i>I</i></button>
          <button type="button" class="doc-tool-btn" data-cmd="underline" title="Subrayado"><u>U</u></button>
          <button type="button" class="doc-tool-btn" data-block="H1" title="Título principal">H1</button>
          <button type="button" class="doc-tool-btn" data-block="H2" title="Subtítulo">H2</button>
          <button type="button" class="doc-tool-btn" data-block="P" title="Párrafo normal">P</button>
          <button type="button" class="doc-tool-btn" data-cmd="insertUnorderedList" title="Lista con viñetas">• Lista</button>
          <button type="button" class="doc-tool-btn" data-cmd="insertOrderedList" title="Lista numerada">1. Lista</button>
          <button type="button" class="doc-tool-btn" data-cmd="justifyLeft" title="Alinear izquierda">Izq</button>
          <button type="button" class="doc-tool-btn" data-cmd="justifyCenter" title="Centrar">Centro</button>
          <button type="button" class="doc-tool-btn" data-cmd="justifyRight" title="Alinear derecha">Der</button>
          <button type="button" class="doc-tool-btn" data-cmd="insertHorizontalRule" title="Línea divisoria">—</button>
        </div>
        <div id="word-editor-sheet" class="doc-editor-sheet" contenteditable="true">${initialHtml}</div>
        <div id="word-doc-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="word-doc-form" class="btn btn-primary">${existingDoc ? 'Guardar cambios' : 'Guardar documento'}</button>
    `,
    onMount: (overlay, close) => {
      const sheet = overlay.querySelector('#word-editor-sheet');

      overlay.querySelectorAll('[data-cmd]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sheet.focus();
          document.execCommand(btn.dataset.cmd, false, null);
        });
      });

      overlay.querySelectorAll('[data-block]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sheet.focus();
          document.execCommand('formatBlock', false, btn.dataset.block);
        });
      });

      overlay.querySelector('#word-doc-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('title') || '').trim();
        const htmlContent = buildStandaloneHtmlDocument(title, sheet.innerHTML);
        const safeSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'documento';
        const file = new File([htmlContent], `${safeSlug}.html`, { type: 'text/html' });

        const uploadFd = new FormData();
        uploadFd.append('file', file);
        uploadFd.append('title', title);
        uploadFd.append('category', fd.get('category'));
        if (fd.get('propertyId')) uploadFd.append('propertyId', fd.get('propertyId'));
        if (fd.get('clientId')) uploadFd.append('clientId', fd.get('clientId'));
        if (fd.get('operationId')) uploadFd.append('operationId', fd.get('operationId'));
        if (fd.get('expirationDate')) uploadFd.append('expirationDate', fd.get('expirationDate'));

        try {
          if (existingDoc) await api.uploadPut(`/api/documents/${existingDoc.id}`, uploadFd);
          else await api.upload('/api/documents', uploadFd);
          showToast(existingDoc ? 'Documento actualizado' : 'Documento creado y guardado en R2');
          close();
          await onSaved();
        } catch (err) {
          overlay.querySelector('#word-doc-err').textContent = err.message;
        }
      });
    },
  });
}

async function openDocumentUploadModal(onSaved) {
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
