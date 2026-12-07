# Sistema Integral de Gestión Inmobiliaria

Aplicación web administrativa para la gestión integral de una inmobiliaria, construida con **HTML5, CSS3 vanilla, JavaScript ES6+**, **Cloudflare Pages**, **Cloudflare Workers** y **Cloudflare R2**.

## Stack tecnológico

- **Frontend**: HTML5, CSS3 vanilla, JavaScript ES6+ (sin frameworks ni librerías externas).
- **Backend**: Cloudflare Workers (API RESTful, lógica de negocio, seguridad, RBAC).
- **Almacenamiento**: Cloudflare R2 (archivos JSON por entidad, fotografías, videos, documentos y backups).

## Estructura del proyecto

- `frontend/`: Aplicación cliente para Cloudflare Pages.
- `worker/`: API y lógica de negocio para Cloudflare Workers + R2.
- `docs/`: Documentación técnica (`architecture.md`, `data-model.md`, `business-logic.md`, `changelog.md`).

## Desarrollo local

### 1. Requisitos
- Node.js 20+
- npm 10+
- Wrangler (`npm install` dentro de `worker/`)

### 2. Ejecutar el backend (Cloudflare Worker + R2 local)
```bash
cd worker
npm install
npm run dev
```
El Worker se inicia por defecto en `http://127.0.0.1:8787` utilizando un bucket R2 local persistido por Wrangler/Miniflare.

### 3. Ejecutar el frontend
Desde la raíz o la carpeta `frontend/`, servir los archivos estáticos (por ejemplo con `npx wrangler pages dev frontend --proxy 8787` o cualquier servidor estático en `http://127.0.0.1:8788`):
```bash
cd worker
npx wrangler pages dev ../frontend --port 8788
```
En `frontend/assets/js/core/api.js`, las peticiones a `/api/*` apuntan automáticamente al mismo origen en producción o a `http://127.0.0.1:8787` cuando se desarrolla en local en otro puerto.

### 4. Primer inicio (Configuración del administrador)
Al abrir la aplicación por primera vez con un bucket R2 vacío, el sistema detecta que no existen usuarios y presenta la pantalla de **Configuración Inicial** para crear la cuenta del administrador principal y los datos básicos de la inmobiliaria.

## Despliegue en Cloudflare

### 1. Crear el bucket R2
```bash
npx wrangler r2 bucket create inmobiliaria-data
```

### 2. Configurar `worker/wrangler.toml`
Verificar el nombre del bucket `inmobiliaria-data` en `[[r2_buckets]]` y configurar la variable `ALLOWED_ORIGIN` con la URL de Cloudflare Pages.

### 3. Configurar secretos del Worker
```bash
cd worker
npx wrangler secret put SESSION_SECRET
```

### 4. Desplegar el Worker
```bash
cd worker
npx wrangler deploy
```

### 5. Desplegar el Frontend en Cloudflare Pages
Conectar el repositorio a Cloudflare Pages apuntando al directorio `frontend/` (sin comando de build) y configurar una ruta/proxy `/api/*` hacia el Worker desplegado (o definir `window.__INMO_API_BASE__` en `index.html`).

## Pruebas automatizadas
```bash
cd worker
npm test
```
Ejecuta pruebas de integración reales sobre la lógica del Worker, persistencia R2 (emulación en memoria fiel a la API de R2), control de concurrencia optimista, autenticación, permisos RBAC, reglas de negocio e integridad referencial.

