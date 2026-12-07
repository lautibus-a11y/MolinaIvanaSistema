/**
 * Script idempotente para actualizar los datos reales (título, precio, moneda,
 * dirección, localidad, superficie, tipo y descripción) de las propiedades en R2
 * a partir de los archivos TXT en "frontend/assets/Descripciones y Precios Propiedades".
 *
 * Opera a través de la API real del Worker (PUT /api/properties/:id), preservando
 * fotografías, códigos, propietarios, historial y cumplimiento 100% CRUD.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../datos-importacion/Descripciones y Precios Propiedades');
const R2_DIR = path.resolve(__dirname, '../.local-r2');
const REMOTE_API_BASE = process.env.API_BASE || '';

/** Mapeo explícito 1-a-1 entre código de propiedad en R2 y su archivo TXT */
const CODE_TO_TXT = {
  'PROP-0001': 'Alquiler/34 - Casa de Campo con Pileta Gorostiaga.txt',
  'PROP-0002': 'Alquiler/27 - Ruben Durero 290.txt',
  'PROP-0003': 'Alquiler/29 - Manuel Antonio Castro.txt',
  'PROP-0005': 'Alquiler/35 - Depto 2 Ambientes Amoblado Canning Center.txt',
  'PROP-0006': 'Alquiler/09 - Departamento 2 Ambientes.txt',
  'PROP-0007': 'Alquiler/36 - Local Comercial Av Otero 2294.txt',
  'PROP-0008': 'Alquiler/24 - Galpon comercial en Pontevedra.txt',
  'PROP-0009': 'Venta/01 - Moderna Casa Quinta de 1500 m.txt',
  'PROP-0010': 'Venta/02 - 33 Orientales 2165.txt',
  'PROP-0011': 'Venta/13 - Cosquin 1400.txt',
  'PROP-0012': 'Venta/14 - Cosquin 1120.txt',
  'PROP-0013': 'Venta/23 - Ceretti 1300.txt',
  'PROP-0014': 'Venta/33 - Ejercito de los Andes.txt',
  'PROP-0015': 'Venta/20 - Gibraltar.txt',
  'PROP-0016': 'Venta/21 - Gibraltar 2.txt',
  'PROP-0017': 'Venta/31 - Casa con Gran Fondo Libre y Renta Activa.txt',
  'PROP-0018': 'Venta/03 - Casa Quinta en Venta Juan Andres Gelly.txt',
  'PROP-0019': 'Venta/10 - Quinta en Esquina sobre Lote de 1135 m.txt',
  'PROP-0020': 'Venta/26 - Casa Quinta con Parque de 1500 m y Piscina.txt',
  'PROP-0021': 'Venta/11 - Casa Quinta 20 de Junio.txt',
  'PROP-0022': 'Venta/30 - Sanabria 3784.txt',
  'PROP-0023': 'Venta/22 - Urien.txt',
  'PROP-0024': 'Venta/28 - Urien 2695 m.txt',
  'PROP-0025': 'Venta/19 - Aguapey.txt',
  'PROP-0026': 'Venta/32 - PH Frente a la Plaza.txt',
  'PROP-0027': 'Venta/16 - Casa Quinta En Venta.txt',
  'PROP-0028': 'Venta/04 - Casa Quinta en Venta Del Porvenir 4354.txt',
  'PROP-0029': 'Venta/17 - La Rosalia - Departamento Independiente.txt',
  'PROP-0030': 'Venta/18 - Dos Casas Quintas Girardot 1345.txt',
  'PROP-0032': 'Venta/07 - Depto Av Rivadavia 14600.txt',
  'PROP-0033': 'Venta/12 - Lote en Alejo Castex.txt',
  'PROP-0034': 'Venta/25 - Terreno de 1100 m en Esquina.txt',
  'PROP-0035': 'Venta/08 - Lote de 1915 m Totalmente Parquizado.txt',
  'PROP-0036': 'Venta/05 - Terreno en Venta 800 m.txt',
  'PROP-0038': 'Venta/15 - Pablo Ceretti.txt',
  'PROP-0039': 'Venta/06 - Terreno Casa a Terminar en Canuelas.txt',
};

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
  if (REMOTE_API_BASE) return fetch(`${REMOTE_API_BASE}${urlPath}`, init);
  return worker.fetch(new Request(`http://127.0.0.1:8790${urlPath}`, init), localEnv);
}

function parseNumberStr(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/\./g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parsePrice(rawPrice, opType) {
  if (!rawPrice) return { price: 0, currency: opType === 'alquiler' ? 'ARS' : 'USD' };
  const usd = rawPrice.match(/USD\s*([\d.,]+)/i);
  if (usd) return { price: parseNumberStr(usd[1]) ?? 0, currency: 'USD' };
  const ars = rawPrice.match(/\$\s*([\d.,]+)/);
  if (ars) return { price: parseNumberStr(ars[1]) ?? 0, currency: 'ARS' };
  return { price: 0, currency: opType === 'alquiler' ? 'ARS' : 'USD' };
}

function parseLocation(rawUbic, fallbackTitle) {
  if (!rawUbic) return { city: 'Buenos Aires', address: fallbackTitle };
  const idx = rawUbic.indexOf('(');
  if (idx > 0 && rawUbic.endsWith(')')) {
    const city = rawUbic.slice(0, idx).trim();
    const address = rawUbic.slice(idx + 1, -1).trim();
    return { city: city || 'Buenos Aires', address: address || fallbackTitle };
  }
  return { city: rawUbic.trim(), address: fallbackTitle };
}

function mapType(rawCat, title) {
  const cat = (rawCat || '').toLowerCase();
  const t = (title || '').toLowerCase();
  if (t.includes('ph ') || t.startsWith('ph')) return 'ph';
  if (cat.includes('departamento') || t.includes('depto') || t.includes('departamento')) return 'departamento';
  if (cat.includes('terreno') || cat.includes('lote')) return 'terreno';
  if (cat.includes('galpon') || t.includes('galpon') || t.includes('galpón')) return 'galpon';
  if (cat.includes('local') || t.includes('local')) return 'local';
  if (cat.includes('casa')) return 'casa';
  return 'casa';
}

function parseTxtFile(content) {
  const get = (label) => {
    const m = content.match(new RegExp(`^${label}:\\s*(.+)$`, 'm'));
    return m ? m[1].trim() : '';
  };

  const title = get('PROPIEDAD');
  const subtitle = get('SUBTÍTULO');
  const opRaw = get('OPERACIÓN').toLowerCase();
  const operationType = opRaw.includes('alquiler') ? 'alquiler' : 'venta';
  const category = get('CATEGORÍA');
  const { price, currency } = parsePrice(get('PRECIO'), operationType);
  const { city, address } = parseLocation(get('UBICACIÓN'), title);
  const surfaceRaw = get('SUPERFICIE');

  const descIdx = content.indexOf('DESCRIPCIÓN:');
  let description = descIdx >= 0 ? content.slice(descIdx + 'DESCRIPCIÓN:'.length).trim() : '';
  description = description.replace(/\*\*/g, '').slice(0, 4900);

  // Extraer superficie total y cubierta si figuran explícitas
  let totalArea = null;
  const supMatch = surfaceRaw.match(/([\d.]+)\s*m/i) || description.match(/(?:lote|terreno|superficie total)[^0-9]{0,25}([\d.]+)\s*m/i);
  if (supMatch) totalArea = parseNumberStr(supMatch[1]);

  let coveredArea = null;
  const covMatch = description.match(/([\d.]+)\s*m²?\s*cubiertos/i) || description.match(/superficie cubierta[:\s]+([\d.]+)\s*m/i);
  if (covMatch) coveredArea = parseNumberStr(covMatch[1]);

  // Ambientes / dormitorios / baños / cochera cuando aparecen explícitos
  const ambMatch = `${title} ${subtitle} ${description}`.match(/(\d+)\s*ambientes/i);
  const rooms = ambMatch ? Number(ambMatch[1]) : null;

  const dormMatch = description.match(/(\d+)\s*(?:dormitorios?|habitaciones?)/i);
  const bedrooms = dormMatch ? Number(dormMatch[1]) : null;

  const bathMatch = description.match(/(\d+)\s*bañ(?:o|os)/i);
  const bathrooms = bathMatch ? Number(bathMatch[1]) : null;

  const garage = /cochera|garaje|estacionamiento/i.test(`${subtitle} ${description}`);

  return {
    title,
    type: mapType(category, `${title} ${subtitle}`),
    operationType,
    price,
    currency,
    address,
    city,
    province: 'Buenos Aires',
    totalArea,
    coveredArea,
    rooms,
    bedrooms,
    bathrooms,
    garage,
    description,
  };
}

async function main() {
  const listRes = await callApi('/api/properties?pageSize=100');
  if (!listRes.ok) throw new Error(`No se pudo consultar /api/properties (${listRes.status})`);
  const { items } = await listRes.json();
  const byCode = new Map(items.map((p) => [p.code, p]));

  let updated = 0;
  let skipped = 0;

  for (const [code, relTxt] of Object.entries(CODE_TO_TXT)) {
    const existing = byCode.get(code);
    if (!existing) {
      console.warn(`[SKIP] No se encontró ${code} en R2`);
      skipped++;
      continue;
    }

    const txtPath = path.join(DATA_DIR, relTxt);
    const content = await fs.readFile(txtPath, 'utf8');
    const parsed = parseTxtFile(content);

    const putRes = await callApi(`/api/properties/${existing.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...parsed,
        expectedVersion: existing.version,
      }),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      console.error(`[ERR] ${code}: ${errText}`);
      continue;
    }

    const { item } = await putRes.json();
    console.log(
      `[OK] ${item.code} | ${item.operationType.padEnd(8)} | ${item.currency} ${String(item.price).padStart(9)} | ${item.city} | ${item.title}`
    );
    updated++;
  }

  console.log(`\nSincronización completada: ${updated} propiedades actualizadas, ${skipped} omitidas.`);
}

main().catch((err) => {
  console.error('[Sync Error]', err);
  process.exit(1);
});
