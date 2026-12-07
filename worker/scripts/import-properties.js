/**
 * Script idempotente para importar las propiedades ubicadas en frontend/assets/Propiedades
 * a través de la API real del Worker (POST /api/properties + POST /api/properties/:id/media).
 *
 * Reglas:
 * - Solo sube 2 imágenes por propiedad: prioriza la que contenga "portada" como principal
 *   y toma la primera imagen restante como segunda fotografía (o las 2 primeras si no hay portada).
 * - Lee descripciones reales de archivos .docx si existen en la carpeta (en macOS vía textutil).
 * - No modifica ni elimina archivos originales de frontend/assets/Propiedades.
 * - Idempotente: omite propiedades cuyo título ya exista en R2.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = path.resolve(__dirname, '../../datos-importacion/Propiedades');
const R2_DIR = path.resolve(__dirname, '../.local-r2');
const REMOTE_API_BASE = process.env.API_BASE || '';

/**
 * Emulación R2 en disco compatible con dev-server.js (worker/.local-r2).
 */
class FsR2Bucket {
  constructor(rootDir) {
    this.rootDir = rootDir;
  }
  filePath(key) {
    return path.join(this.rootDir, key);
  }
  metaPath(key) {
    return path.join(this.rootDir, `${key}.__meta.json`);
  }
  async get(key) {
    try {
      const bytes = await fs.readFile(this.filePath(key));
      let meta = { etag: 'local', httpMetadata: {}, customMetadata: {} };
      try {
        meta = JSON.parse(await fs.readFile(this.metaPath(key), 'utf8'));
      } catch {}
      return {
        key,
        etag: meta.etag,
        httpEtag: meta.etag,
        size: bytes.byteLength,
        httpMetadata: meta.httpMetadata || {},
        customMetadata: meta.customMetadata || {},
        body: bytes,
        async text() {
          return bytes.toString('utf8');
        },
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      };
    } catch {
      return null;
    }
  }
  async put(key, value, options = {}) {
    const fp = this.filePath(key);
    const mp = this.metaPath(key);
    if (options?.onlyIf?.etagMatches) {
      try {
        const curMeta = JSON.parse(await fs.readFile(mp, 'utf8'));
        if (curMeta.etag !== options.onlyIf.etagMatches) return null;
      } catch {
        return null;
      }
    }
    await fs.mkdir(path.dirname(fp), { recursive: true });
    const buf =
      typeof value === 'string'
        ? Buffer.from(value, 'utf8')
        : value instanceof ArrayBuffer
        ? Buffer.from(value)
        : Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    await fs.writeFile(fp, buf);
    const etag = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    await fs.writeFile(
      mp,
      JSON.stringify({
        etag,
        uploaded: new Date().toISOString(),
        httpMetadata: options.httpMetadata || {},
        customMetadata: options.customMetadata || {},
      })
    );
    return { key, etag };
  }
  async delete(key) {
    await fs.rm(this.filePath(key), { force: true });
    await fs.rm(this.metaPath(key), { force: true });
  }
  async list({ prefix = '' } = {}) {
    const objects = [];
    async function walk(dir, relBase) {
      let entries = [];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const rel = relBase ? `${relBase}/${e.name}` : e.name;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full, rel);
        else if (!e.name.endsWith('.__meta.json') && rel.startsWith(prefix)) {
          const st = await fs.stat(full);
          objects.push({ key: rel, size: st.size, uploaded: st.mtime.toISOString() });
        }
      }
    }
    await walk(this.rootDir, '');
    return { objects, truncated: false };
  }
}

const localEnv = {
  INMO_BUCKET: new FsR2Bucket(R2_DIR),
  ENVIRONMENT: 'development',
  ALLOWED_ORIGIN: 'http://127.0.0.1:8790',
};

async function callApi(urlPath, init = {}) {
  if (REMOTE_API_BASE) {
    return fetch(`${REMOTE_API_BASE}${urlPath}`, init);
  }
  const req = new Request(`http://127.0.0.1:8790${urlPath}`, init);
  return worker.fetch(req, localEnv);
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif)$/i;
const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

function cleanName(raw) {
  return raw
    .replace(/--+/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/marca de agua/gi, '')
    .replace(/\s*!\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(str) {
  return str
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 2 || w === w.toUpperCase() ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()))
    .join(' ');
}

function inferType(categoryFolder, propName) {
  const lower = propName.toLowerCase();
  if (categoryFolder.includes('casa')) return 'casa';
  if (categoryFolder.includes('departamento')) return 'departamento';
  if (categoryFolder.includes('terreno')) return 'terreno';
  if (categoryFolder.includes('local')) {
    return lower.includes('galpon') ? 'galpon' : 'local';
  }
  return 'otro';
}

function inferCity(rawName, docxText = '') {
  const haystack = `${rawName} ${docxText}`.toLowerCase();
  const known = [
    ['20 de junio', '20 de Junio'],
    ['pontevedra', 'Pontevedra'],
    ['marcos paz', 'Marcos Paz'],
    ['m_paz', 'Marcos Paz'],
    ['canning', 'Canning'],
    ['caseros', 'Caseros'],
    ['catan', 'González Catán'],
    ['canuelas', 'Cañuelas'],
    ['cañuelas', 'Cañuelas'],
    ['la matanza', 'La Matanza'],
    ['merlo', 'Merlo'],
  ];
  for (const [needle, label] of known) {
    if (haystack.includes(needle)) return label;
  }
  return 'Buenos Aires';
}

function extractMetadataFromDocx(text, operationType) {
  if (!text) return {};
  const meta = { description: text.trim().slice(0, 4800) };

  // Extraer precio explícito solo si figura claramente en el .docx
  const usdMatch = text.match(/USD\s*([\d.,]+)/i);
  const arsMatch = text.match(/\$\s*([\d]{3}(?:\.[\d]{3})+)/);
  if (usdMatch) {
    const val = Number(usdMatch[1].replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(val) && val > 0) {
      meta.price = val;
      meta.currency = 'USD';
    }
  } else if (arsMatch && operationType === 'alquiler') {
    const val = Number(arsMatch[1].replace(/\./g, ''));
    if (Number.isFinite(val) && val > 0) {
      meta.price = val;
      meta.currency = 'ARS';
    }
  }

  // Superficie total / cubierta si figuran explícitas
  const totalMatch = text.match(/superficie\s+total[:\s]+([\d.]+)\s*m/i);
  if (totalMatch) meta.totalArea = Number(totalMatch[1].replace(/\./g, ''));
  const covMatch = text.match(/superficie\s+cubierta[:\s]+([\d.]+)\s*m/i);
  if (covMatch) meta.coveredArea = Number(covMatch[1].replace(/\./g, ''));

  return meta;
}

async function readDocxText(filePath) {
  try {
    const { stdout } = await execFileAsync('textutil', ['-convert', 'txt', '-stdout', filePath]);
    return stdout.trim();
  } catch {
    return '';
  }
}

function pickTwoImages(imageFiles) {
  const sorted = [...imageFiles].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  if (sorted.length <= 2) {
    // Si hay portada entre las 2, ponerla primera para que sea isPrimary
    const pIdx = sorted.findIndex((f) => /portada/i.test(f));
    if (pIdx > 0) {
      const [p] = sorted.splice(pIdx, 1);
      sorted.unshift(p);
    }
    return sorted;
  }
  const portada = sorted.find((f) => /portada/i.test(f));
  if (portada) {
    const second = sorted.find((f) => f !== portada);
    return [portada, second].filter(Boolean);
  }
  return sorted.slice(0, 2);
}

async function discoverProperties() {
  const results = [];
  const opDirs = await fs.readdir(SOURCE_DIR, { withFileTypes: true });

  for (const opEntry of opDirs) {
    if (!opEntry.isDirectory() || opEntry.name.startsWith('.')) continue;
    const operationType = opEntry.name.toLowerCase() === 'alquiler' ? 'alquiler' : 'venta';
    const opPath = path.join(SOURCE_DIR, opEntry.name);
    const catDirs = await fs.readdir(opPath, { withFileTypes: true });

    for (const catEntry of catDirs) {
      if (!catEntry.isDirectory() || catEntry.name.startsWith('.')) continue;
      const catPath = path.join(opPath, catEntry.name);
      const propEntries = await fs.readdir(catPath, { withFileTypes: true });

      // Agrupar archivos sueltos (ej. Terreno-Alejo-Castex-*.jpg) si existen
      const looseImages = propEntries
        .filter((e) => e.isFile() && IMAGE_EXT_RE.test(e.name))
        .map((e) => e.name);

      if (looseImages.length > 0) {
        const chosen = pickTwoImages(looseImages).map((f) => path.join(catPath, f));
        results.push({
          title: 'Terreno Alejo Castex',
          address: 'Alejo Castex',
          city: 'Buenos Aires',
          operationType,
          type: inferType(catEntry.name, 'Terreno Alejo Castex'),
          imagePaths: chosen,
          docxPath: null,
        });
      }

      for (const propEntry of propEntries) {
        if (!propEntry.isDirectory() || propEntry.name.startsWith('.')) continue;
        const propPath = path.join(catPath, propEntry.name);
        const files = (await fs.readdir(propPath)).filter((f) => !f.startsWith('.'));
        const images = files.filter((f) => IMAGE_EXT_RE.test(f));
        if (images.length === 0) continue;

        const chosen = pickTwoImages(images).map((f) => path.join(propPath, f));
        const docxFile = files.find((f) => /\.docx$/i.test(f));
        const cleaned = cleanName(propEntry.name);
        const title = titleCase(cleaned);

        results.push({
          title,
          address: title,
          city: inferCity(propEntry.name),
          operationType,
          type: inferType(catEntry.name, propEntry.name),
          imagePaths: chosen,
          docxPath: docxFile ? path.join(propPath, docxFile) : null,
        });
      }
    }
  }

  return results;
}

async function main() {
  const health = await callApi('/api/health');
  if (!health.ok) {
    throw new Error(`La API no responde correctamente (HTTP ${health.status})`);
  }

  const existingRes = await callApi('/api/properties?pageSize=100');
  const existingData = await existingRes.json();
  const existingTitles = new Set((existingData.items || []).map((p) => p.title.trim().toLowerCase()));

  const discovered = await discoverProperties();
  console.log(`Propiedades detectadas en Assets/Propiedades: ${discovered.length}`);

  let created = 0;
  let skipped = 0;

  for (const item of discovered) {
    if (existingTitles.has(item.title.trim().toLowerCase())) {
      skipped++;
      continue;
    }

    const docxText = item.docxPath ? await readDocxText(item.docxPath) : '';
    const extra = extractMetadataFromDocx(docxText, item.operationType);
    const city = inferCity(item.title, docxText);

    const payload = {
      title: item.title,
      type: item.type,
      operationType: item.operationType,
      price: extra.price ?? 0,
      currency: extra.currency || (item.operationType === 'alquiler' ? 'ARS' : 'USD'),
      address: item.address,
      city,
      province: 'Buenos Aires',
      totalArea: extra.totalArea ?? null,
      coveredArea: extra.coveredArea ?? null,
      description: extra.description || '',
      status: 'disponible',
    };

    const createRes = await callApi('/api/properties', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      console.error(`Error creando "${item.title}": ${errText}`);
      continue;
    }

    const { item: createdProp } = await createRes.json();

    // Subir exactamente las 2 imágenes seleccionadas (la primera queda como principal/portada)
    const fd = new FormData();
    for (const imgPath of item.imagePaths) {
      const buf = await fs.readFile(imgPath);
      const ext = path.extname(imgPath).toLowerCase();
      const mime = MIME_BY_EXT[ext] || 'image/jpeg';
      const filename = path.basename(imgPath);
      fd.append('files', new File([buf], filename, { type: mime }));
    }

    const mediaRes = await callApi(`/api/properties/${createdProp.id}/media`, {
      method: 'POST',
      body: fd,
    });

    if (!mediaRes.ok) {
      const errText = await mediaRes.text();
      console.error(`Error subiendo imágenes de "${createdProp.code}": ${errText}`);
    } else {
      const { item: withMedia } = await mediaRes.json();
      console.log(
        `[OK] ${withMedia.code} | ${withMedia.operationType.padEnd(8)} | ${withMedia.type.padEnd(12)} | ${withMedia.photos.length} fotos | ${withMedia.title}`
      );
    }

    created++;
  }

  console.log(`\nImportación finalizada: ${created} creadas, ${skipped} omitidas (ya existían).`);
}

main().catch((err) => {
  console.error('[Import Error]', err);
  process.exit(1);
});
