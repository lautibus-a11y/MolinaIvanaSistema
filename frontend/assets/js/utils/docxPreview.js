import { esc } from './format.js';

/**
 * Descomprime y renderiza archivos .docx (OOXML ZIP) en HTML limpio
 * usando únicamente APIs nativas del navegador (DecompressionStream + DOMParser).
 */
async function inflateRaw(compressedBytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function extractZipEntry(arrayBuffer, targetName) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Buscar firma End of Central Directory (0x06054b50) desde el final
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Archivo DOCX inválido (sin estructura ZIP)');

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let ptr = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();

  for (let i = 0; i < cdEntries; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));

    if (name === targetName) {
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compSize);
      if (method === 0) return slice;
      if (method === 8) return await inflateRaw(slice);
      throw new Error(`Método de compresión ZIP no soportado (${method})`);
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function renderRun(runEl) {
  let text = '';
  for (const child of runEl.childNodes) {
    const ln = child.localName;
    if (ln === 't') text += child.textContent || '';
    else if (ln === 'tab') text += '    ';
    else if (ln === 'br') text += '\n';
  }
  if (!text) return '';
  let html = esc(text).replace(/\n/g, '<br/>');
  const rPr = Array.from(runEl.childNodes).find((n) => n.localName === 'rPr');
  if (rPr) {
    const has = (tag) => Array.from(rPr.childNodes).some((n) => n.localName === tag && n.getAttribute('w:val') !== '0' && n.getAttribute('w:val') !== 'false');
    if (has('b')) html = `<strong>${html}</strong>`;
    if (has('i')) html = `<em>${html}</em>`;
    if (has('u')) html = `<u>${html}</u>`;
  }
  return html;
}

function renderParagraph(pEl) {
  const pPr = Array.from(pEl.childNodes).find((n) => n.localName === 'pPr');
  const styleEl = pPr ? Array.from(pPr.childNodes).find((n) => n.localName === 'pStyle') : null;
  const styleVal = (styleEl?.getAttribute('w:val') || '').toLowerCase();
  const isList = pPr ? Array.from(pPr.childNodes).some((n) => n.localName === 'numPr') : false;

  let inner = '';
  for (const child of pEl.childNodes) {
    if (child.localName === 'r') inner += renderRun(child);
    else if (child.localName === 'hyperlink') {
      for (const hChild of child.childNodes) {
        if (hChild.localName === 'r') inner += renderRun(hChild);
      }
    }
  }
  if (!inner.trim()) return '<p style="height:8px;margin:0;"></p>';
  if (styleVal.includes('heading1') || styleVal.includes('title') || styleVal.includes('ttulo1')) {
    return `<h1 style="font-size:20px;margin:14px 0 8px;">${inner}</h1>`;
  }
  if (styleVal.includes('heading2') || styleVal.includes('ttulo2')) {
    return `<h2 style="font-size:16px;margin:12px 0 6px;">${inner}</h2>`;
  }
  if (isList) {
    return `<div style="padding-left:18px;margin:4px 0;">• ${inner}</div>`;
  }
  return `<p style="margin:6px 0;">${inner}</p>`;
}

function renderTable(tblEl) {
  const rows = Array.from(tblEl.childNodes).filter((n) => n.localName === 'tr');
  const rowsHtml = rows
    .map((tr) => {
      const cells = Array.from(tr.childNodes).filter((n) => n.localName === 'tc');
      return `<tr>${cells
        .map((tc) => {
          const content = Array.from(tc.childNodes)
            .filter((n) => n.localName === 'p')
            .map(renderParagraph)
            .join('');
          return `<td style="border:1px solid #E5E5E5;padding:6px 8px;vertical-align:top;">${content}</td>`;
        })
        .join('')}</tr>`;
    })
    .join('');
  return `<table style="width:100%;border-collapse:collapse;margin:12px 0;font-size:13px;">${rowsHtml}</table>`;
}

export async function renderDocxToHtml(arrayBuffer) {
  const xmlBytes = await extractZipEntry(arrayBuffer, 'word/document.xml');
  if (!xmlBytes) {
    throw new Error('No se encontró word/document.xml dentro del archivo.');
  }
  const xmlStr = new TextDecoder().decode(xmlBytes);
  const xmlDoc = new DOMParser().parseFromString(xmlStr, 'application/xml');
  const body = xmlDoc.getElementsByTagNameNS('*', 'body')[0];
  if (!body) throw new Error('Estructura XML de documento Word no reconocida.');

  const parts = [];
  for (const node of body.childNodes) {
    if (node.localName === 'p') parts.push(renderParagraph(node));
    else if (node.localName === 'tbl') parts.push(renderTable(node));
  }
  return parts.join('') || '<p class="text-muted">Documento vacío.</p>';
}
