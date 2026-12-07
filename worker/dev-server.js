/**
 * Servidor de desarrollo local sin dependencias externas.
 * Sirve el frontend (../frontend) y ejecuta el Cloudflare Worker (src/index.js)
 * con persistencia real en disco (worker/.local-r2/) emulando Cloudflare R2.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '../frontend');
const R2_DIR = path.resolve(__dirname, '.local-r2');
const PORT = Number(process.env.PORT || 8787);

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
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
        if (e.isDirectory()) {
          await walk(full, rel);
        } else if (!e.name.endsWith('.__meta.json') && rel.startsWith(prefix)) {
          const st = await fs.stat(full);
          objects.push({ key: rel, size: st.size, uploaded: st.mtime.toISOString() });
        }
      }
    }
    await walk(this.rootDir, '');
    return { objects, truncated: false };
  }
}

const env = {
  INMO_BUCKET: new FsR2Bucket(R2_DIR),
  ENVIRONMENT: 'development',
  ALLOWED_ORIGIN: `http://127.0.0.1:${PORT}`,
  SESSION_TTL_HOURS: '24',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

    // Proxy /api/* al Cloudflare Worker
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bodyBuf = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      }
      const request = new Request(url.toString(), {
        method: req.method,
        headers,
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : bodyBuf,
      });
      const workerRes = await worker.fetch(request, env);
      res.statusCode = workerRes.status;
      workerRes.headers.forEach((val, key) => res.setHeader(key, val));
      const arr = await workerRes.arrayBuffer();
      res.end(Buffer.from(arr));
      return;
    }

    // Servir archivos estáticos del frontend
    let relPath = url.pathname === '/' ? '/index.html' : url.pathname;
    let filePath = path.join(FRONTEND_DIR, relPath);
    try {
      const st = await fs.stat(filePath);
      if (st.isDirectory()) filePath = path.join(FRONTEND_DIR, 'index.html');
    } catch {
      filePath = path.join(FRONTEND_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(await fs.readFile(filePath));
  } catch (err) {
    res.statusCode = 500;
    res.end(`Server error: ${err.message}`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Sistema Inmobiliario corriendo en http://127.0.0.1:${PORT}`);
  console.log(`Persistencia R2 local en ${R2_DIR}`);
});

