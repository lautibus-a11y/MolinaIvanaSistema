import { api, getApiUrl } from '../../core/api.js';
import { can, store } from '../../core/store.js';
import { esc, formatBytes, formatDate, LABELS } from '../../utils/format.js';
import { icons } from '../../utils/icons.js';
import { renderDocxToHtml } from '../../utils/docxPreview.js';
import { confirmAction, emptyState, openModal, showToast } from '../../components/ui.js';
import { mountSearchableSelect } from '../../components/searchable-select.js';

export async function renderDocuments(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Documentación</h1>
        <p>Creá documentos con editor estilo Word o subí archivos a Cloudflare R2 con vista previa</p>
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
 * Previsualización universal de documentos (imágenes, PDF, HTML, TXT y DOCX nativo sin librerías externas).
 */
export async function openDocumentPreviewModal(doc, onUpdated = null) {
  const previewUrl = getApiUrl(`/api/documents/${doc.id}/preview`);
  const downloadUrl = getApiUrl(`/api/documents/${doc.id}/download`);
  const mime = doc.mimeType || '';
  const isDocx =
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    /\.docx$/i.test(doc.filename || '');

  let bodyHtml = '';
  if (mime.startsWith('image/')) {
    bodyHtml = `<div style="text-align:center;"><img src="${esc(previewUrl)}" alt="${esc(doc.title)}" style="max-height:70vh; margin:0 auto; border-radius:8px;" /></div>`;
  } else if (mime === 'application/pdf' || mime === 'text/html') {
    bodyHtml = `<iframe id="doc-preview-iframe" class="doc-preview-frame" src="${esc(previewUrl)}" title="${esc(doc.title)}"></iframe>`;
  } else if (isDocx) {
    bodyHtml = `<div id="docx-preview-box" class="docx-preview-paper"><p class="text-muted">Renderizando documento Word...</p></div>`;
  } else if (mime === 'text/plain') {
    bodyHtml = `<pre id="doc-txt-preview" style="white-space:pre-wrap; background:#FAFAFA; padding:16px; border:1px solid var(--color-gray-border); border-radius:8px; max-height:65vh; overflow:auto; font-size:13px;">Cargando vista previa...</pre>`;
  } else {
    bodyHtml = `
      <div class="empty-state">
        <div class="text-muted">${icons.documents}</div>
        <h3>${esc(doc.title)}</h3>
        <p>${esc(doc.filename)} (${formatBytes(doc.size)}) — Descargá el archivo para abrirlo en su aplicación correspondiente.</p>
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
      ${mime === 'text/html' || isDocx ? `<button type="button" class="btn btn-secondary" id="btn-prev-print">Imprimir / PDF</button>` : ''}
      <a class="btn btn-primary" href="${esc(downloadUrl)}" target="_blank">${icons.download} Descargar</a>
      <button type="button" class="btn btn-secondary" data-close-modal>Cerrar</button>
    `,
    onMount: async (overlay, close) => {
      if (isDocx) {
        const box = overlay.querySelector('#docx-preview-box');
        try {
          const res = await fetch(previewUrl, { credentials: 'include' });
          const buf = await res.arrayBuffer();
          box.innerHTML = await renderDocxToHtml(buf);
        } catch (err) {
          box.innerHTML = `<p class="form-error">No se pudo previsualizar este archivo Word (${esc(err.message)}). Podés descargarlo con el botón inferior.</p>`;
        }
      } else if (mime === 'text/plain') {
        try {
          const res = await fetch(previewUrl, { credentials: 'include' });
          overlay.querySelector('#doc-txt-preview').textContent = await res.text();
        } catch {
          overlay.querySelector('#doc-txt-preview').textContent = 'No se pudo cargar el contenido.';
        }
      }

      overlay.querySelector('#btn-prev-print')?.addEventListener('click', () => {
        const iframe = overlay.querySelector('#doc-preview-iframe');
        if (iframe?.contentWindow) {
          iframe.contentWindow.print();
          return;
        }
        const docxBox = overlay.querySelector('#docx-preview-box');
        if (docxBox) {
          const w = window.open('', '_blank', 'width=820,height=700');
          w.document.write(buildStandaloneHtmlDocument(doc.title, docxBox.innerHTML));
          w.document.close();
          w.print();
        }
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
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #141414; max-width: 780px; margin: 32px auto; padding: 0 24px; line-height: 1.7; font-size: 14.5px; }
    h1 { font-size: 22px; margin-bottom: 12px; border-bottom: 1px solid #E5E5E5; padding-bottom: 8px; }
    h2 { font-size: 17px; margin-top: 20px; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; }
    td, th { border: 1px solid #D4D4D4; padding: 6px 8px; }
    hr { border: none; border-top: 1px solid #E5E5E5; margin: 18px 0; }
    @media print { body { margin: 0; max-width: none; } }
  </style>
</head>
<body>${innerHtml}</body>
</html>`;
}

const TEMPLATES = {
  reserva: (agency) => `
    <h1>RESERVA DE COMPRA / ALQUILER</h1>
    <p><strong>${esc(agency)}</strong> — Fecha: ${new Date().toLocaleDateString('es-AR')}</p>
    <p>En la ciudad de Buenos Aires, se recibe del Sr./Sra. ________________________ (DNI ____________) la suma de ________________________ en concepto de <strong>reserva ad referendum</strong> del propietario por el inmueble ubicado en ________________________.</p>
    <h2>Condiciones acordadas</h2>
    <ul><li>Precio ofrecido: ________________________</li><li>Plazo de validez de la reserva: ______ días hábiles.</li><li>Observaciones: ________________________</li></ul>
    <hr/>
    <p>Firma del interesado: ________________________ &nbsp;&nbsp;&nbsp; Firma de la inmobiliaria: ________________________</p>
  `,
  recibo: (agency) => `
    <h1>RECIBO DE SEÑA / HONORARIOS</h1>
    <p><strong>${esc(agency)}</strong> — Fecha: ${new Date().toLocaleDateString('es-AR')}</p>
    <p>Recibí de ________________________ la cantidad de ________________________ en concepto de ________________________ correspondiente a la propiedad ________________________.</p>
    <hr/>
    <p>Firma y aclaración: ________________________</p>
  `,
  autorizacion: (agency) => `
    <h1>AUTORIZACIÓN DE COMERCIALIZACIÓN</h1>
    <p><strong>${esc(agency)}</strong> — Fecha: ${new Date().toLocaleDateString('es-AR')}</p>
    <p>Por la presente autorizo a <strong>${esc(agency)}</strong> a ofrecer en venta/alquiler el inmueble de mi propiedad ubicado en ________________________ por el valor de ________________________.</p>
    <h2>Honorarios y plazo</h2>
    <ul><li>Plazo de vigencia: ______ días.</li><li>Comisión pactada: _____%</li></ul>
    <hr/>
    <p>Firma del propietario: ________________________ &nbsp;&nbsp;&nbsp; DNI: ________________</p>
  `,
};

/**
 * Editor de documentos estilo Word (hoja A4, fuentes, tamaños, color, tablas, plantillas) persistido en R2.
 */
export async function openWordEditorModal(
  existingDoc,
  onSaved,
  { defaultPropertyId = '', defaultClientId = '' } = {}
) {
  const [propsRes, clientsRes, opsRes] = await Promise.all([
    api.get('/api/properties?pageSize=100').catch(() => ({ items: [] })),
    api.get('/api/clients').catch(() => ({ items: [] })),
    api.get('/api/operations').catch(() => ({ items: [] })),
  ]);

  const agencyName = store.agency?.name || 'Inmobiliaria';
  let initialHtml = `<h1>${esc(agencyName)}</h1><p>Escribí aquí el contenido del documento...</p>`;
  if (existingDoc) {
    try {
      const res = await fetch(getApiUrl(`/api/documents/${existingDoc.id}/preview`), { credentials: 'include' });
      const raw = await res.text();
      const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      initialHtml = bodyMatch ? bodyMatch[1] : raw;
    } catch {}
  }

  const d = existingDoc || {
    category: 'contrato',
    propertyId: defaultPropertyId,
    clientId: defaultClientId,
  };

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
            <label class="form-label">Propiedad asociada</label>
            <div id="word-prop-combo"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Cliente asociado</label>
            <div id="word-client-combo"></div>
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

        <div class="word-ribbon" role="toolbar" aria-label="Herramientas estilo Word">
          <select id="word-template" title="Insertar plantilla rápida">
            <option value="">Plantilla...</option>
            <option value="reserva">Reserva</option>
            <option value="recibo">Recibo</option>
            <option value="autorizacion">Autorización</option>
          </select>
          <select id="word-font" title="Tipografía">
            <option value="Inter, sans-serif">Sans-serif</option>
            <option value="Georgia, serif">Serif (Formal)</option>
            <option value="monospace">Monospace</option>
          </select>
          <select id="word-size" title="Tamaño">
            <option value="3">Normal</option>
            <option value="2">Pequeño</option>
            <option value="4">Mediano</option>
            <option value="5">Grande</option>
            <option value="6">Título</option>
          </select>
          <span class="word-ribbon-sep"></span>
          <button type="button" class="doc-tool-btn" data-cmd="bold" title="Negrita"><b>B</b></button>
          <button type="button" class="doc-tool-btn" data-cmd="italic" title="Cursiva"><i>I</i></button>
          <button type="button" class="doc-tool-btn" data-cmd="underline" title="Subrayado"><u>U</u></button>
          <button type="button" class="doc-tool-btn" data-cmd="strikeThrough" title="Tachado"><s>S</s></button>
          <input type="color" id="word-color" title="Color de texto" value="#141414" style="width:28px; height:30px; border:1px solid var(--color-gray-border); border-radius:4px; padding:2px; background:#fff; cursor:pointer;" />
          <span class="word-ribbon-sep"></span>
          <button type="button" class="doc-tool-btn" data-block="H1" title="Título principal">H1</button>
          <button type="button" class="doc-tool-btn" data-block="H2" title="Subtítulo">H2</button>
          <button type="button" class="doc-tool-btn" data-block="P" title="Párrafo">P</button>
          <button type="button" class="doc-tool-btn" data-cmd="insertUnorderedList" title="Viñetas">• Lista</button>
          <button type="button" class="doc-tool-btn" data-cmd="insertOrderedList" title="Numerada">1. Lista</button>
          <span class="word-ribbon-sep"></span>
          <button type="button" class="doc-tool-btn" data-cmd="justifyLeft" title="Izquierda">Izq</button>
          <button type="button" class="doc-tool-btn" data-cmd="justifyCenter" title="Centrar">Cen</button>
          <button type="button" class="doc-tool-btn" data-cmd="justifyRight" title="Derecha">Der</button>
          <button type="button" class="doc-tool-btn" data-cmd="justifyFull" title="Justificar">Just</button>
          <span class="word-ribbon-sep"></span>
          <button type="button" class="doc-tool-btn" id="btn-insert-table" title="Insertar tabla">Tabla</button>
          <button type="button" class="doc-tool-btn" data-cmd="insertHorizontalRule" title="Línea divisoria">—</button>
          <button type="button" class="doc-tool-btn" data-cmd="undo" title="Deshacer">↶</button>
          <button type="button" class="doc-tool-btn" data-cmd="redo" title="Rehacer">↷</button>
        </div>
        <div class="word-workspace">
          <div id="word-editor-sheet" class="word-page" contenteditable="true">${initialHtml}</div>
        </div>
        <div class="word-statusbar">
          <span id="word-count">0 palabras</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-word-print" style="height:24px; font-size:11.5px;">Imprimir / Guardar PDF</button>
        </div>
        <div id="word-doc-err" class="form-error mt-2"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
      <button type="submit" form="word-doc-form" class="btn btn-primary">${existingDoc ? 'Guardar cambios' : 'Guardar documento'}</button>
    `,
    onMount: (overlay, close) => {
      const sheet = overlay.querySelector('#word-editor-sheet');
      const countEl = overlay.querySelector('#word-count');

      const updateCount = () => {
        const text = (sheet.innerText || '').trim();
        const words = text ? text.split(/\s+/).length : 0;
        countEl.textContent = `${words} palabras · ${text.length} caracteres`;
      };
      sheet.addEventListener('input', updateCount);
      updateCount();

      const propItems = (propsRes.items || []).map((p) => ({
        id: p.id,
        label: `${p.code} — ${p.title}`,
        sub: p.city || '',
        searchText: `${p.address || ''} ${p.city || ''}`,
        thumbUrl: p.primaryPhotoId ? getApiUrl(`/api/properties/${p.id}/media/${p.primaryPhotoId}`) : null,
      }));
      mountSearchableSelect(overlay.querySelector('#word-prop-combo'), {
        name: 'propertyId',
        items: propItems,
        value: d.propertyId || '',
        placeholder: 'Buscar propiedad...',
        showThumbnail: true,
      });

      const clientItems = (clientsRes.items || []).map((c) => ({
        id: c.id,
        label: c.fullName,
        sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
        searchText: `${c.email || ''} ${c.phone || ''}`,
      }));
      mountSearchableSelect(overlay.querySelector('#word-client-combo'), {
        name: 'clientId',
        items: clientItems,
        value: d.clientId || '',
        placeholder: 'Buscar cliente...',
      });

      overlay.querySelector('#word-template')?.addEventListener('change', (e) => {
        const key = e.target.value;
        if (key && TEMPLATES[key]) {
          sheet.innerHTML = TEMPLATES[key](agencyName);
          updateCount();
        }
        e.target.value = '';
      });

      overlay.querySelector('#word-font')?.addEventListener('change', (e) => {
        sheet.focus();
        document.execCommand('fontName', false, e.target.value);
      });

      overlay.querySelector('#word-size')?.addEventListener('change', (e) => {
        sheet.focus();
        document.execCommand('fontSize', false, e.target.value);
      });

      overlay.querySelector('#word-color')?.addEventListener('input', (e) => {
        sheet.focus();
        document.execCommand('foreColor', false, e.target.value);
      });

      overlay.querySelector('#btn-insert-table')?.addEventListener('click', () => {
        sheet.focus();
        document.execCommand(
          'insertHTML',
          false,
          '<table><tr><th>Concepto</th><th>Detalle</th></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table><p></p>'
        );
      });

      overlay.querySelector('#btn-word-print')?.addEventListener('click', () => {
        const title = overlay.querySelector('[name="title"]').value || 'Documento';
        const w = window.open('', '_blank', 'width=820,height=700');
        w.document.write(buildStandaloneHtmlDocument(title, sheet.innerHTML));
        w.document.close();
        w.print();
      });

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
            <label class="form-label">Archivo (PDF, DOCX, imagen, Excel, TXT — máx. 15 MB) *</label>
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
            <div id="updoc-prop-combo"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Cliente</label>
            <div id="updoc-client-combo"></div>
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
      mountSearchableSelect(overlay.querySelector('#updoc-prop-combo'), {
        name: 'propertyId',
        items: (propsRes.items || []).map((p) => ({
          id: p.id,
          label: `${p.code} — ${p.title}`,
          sub: p.city || '',
          thumbUrl: p.primaryPhotoId ? getApiUrl(`/api/properties/${p.id}/media/${p.primaryPhotoId}`) : null,
        })),
        placeholder: 'Buscar propiedad...',
        showThumbnail: true,
      });

      mountSearchableSelect(overlay.querySelector('#updoc-client-combo'), {
        name: 'clientId',
        items: (clientsRes.items || []).map((c) => ({
          id: c.id,
          label: c.fullName,
          sub: [c.dni ? `DNI ${c.dni}` : '', c.whatsapp || c.phone || ''].filter(Boolean).join(' · '),
        })),
        placeholder: 'Buscar cliente...',
      });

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
