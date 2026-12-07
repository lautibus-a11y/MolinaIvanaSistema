# Arquitectura del Sistema Integral de Gestión Inmobiliaria

## 1. Visión general

El sistema es una aplicación web administrativa (SPA sin frameworks) diseñada para operar de forma nativa sobre la infraestructura serverless de **Cloudflare**:

- **Frontend**: HTML5, CSS3 vanilla y JavaScript ES6+ (módulos nativos), alojado en **Cloudflare Pages**.
- **Backend / API**: **Cloudflare Workers** en JavaScript ES6+, responsable exclusivo de la lógica de negocio, autenticación, autorización, validaciones y acceso a datos.
- **Almacenamiento**: **Cloudflare R2** para persistencia de entidades en formato JSON, archivos multimedia (fotografías/videos de propiedades) y documentación digital.

## 2. Separación de responsabilidades

```text
Navegador (Cloudflare Pages)
   │  HTTPS + Cookies HttpOnly/Secure + Header X-CSRF-Token
   ▼
Cloudflare Worker (/api/*)
   ├── Middleware (CORS, Auth/Session, CSRF, RBAC, Error Handler)
   ├── Router (enrutamiento RESTful por módulo)
   ├── Modules (controladores + lógica de negocio + validadores)
   ├── Services (reglas transversales, integridad referencial, auditoría, backups)
   └── Repositories (acceso a R2 con control de versión optimista vía ETag)
   ▼
Cloudflare R2 Bucket (INMO_BUCKET)
   ├── data/{entidad}/...
   ├── media/properties/{propertyId}/...
   ├── media/documents/{documentId}/...
   └── backups/{timestamp}/...
```

### Principios aplicados

- **El frontend nunca accede directamente a R2** ni ejecuta reglas críticas de negocio.
- **El Worker valida toda entrada**, verifica permisos por rol y aplica reglas de integridad referencial antes de persistir.
- **Alta cohesión por módulo**: cada dominio (`properties`, `clients`, `interested`, `operations`, `visits`, `tasks`, `finances`, `documents`, `reports`, `users`, `settings`) encapsula sus rutas, validaciones y reglas de negocio.
- **Sin dependencias innecesarias**: 0 librerías externas en el frontend y 0 dependencias de runtime en el Worker (usa Web Crypto API y Fetch API nativas de Cloudflare Workers).

## 3. Estructura de directorios

```text
/
├── frontend/
│   ├── index.html
│   ├── _redirects
│   └── assets/
│       ├── css/
│       │   ├── variables.css      # Tokens de diseño (paleta, tipografía, espaciado, radios, sombras)
│       │   ├── main.css           # Reset, tipografía base, utilidades
│       │   ├── layout.css         # App shell, sidebar categorizado, topbar, responsive
│       │   ├── components.css     # Design System (botones, cards, modales, badges, tablas, forms, toasts)
│       │   └── modules/           # Estilos específicos por módulo (properties, calendar, operations, etc.)
│       └── js/
│           ├── app.js             # Punto de entrada, inicialización, navegación y sesión
│           ├── core/              # api.js, router.js, store.js, auth.js
│           ├── components/        # modal.js, toast.js, confirm.js, badges.js, pagination.js, empty-state.js
│           ├── utils/             # dom.js, format.js, icons.js, validators.js
│           └── modules/           # dashboard, properties, clients, interested, operations,
│                                  # calendar, visits, tasks, finances, documents, reports, settings
├── worker/
│   ├── wrangler.toml
│   ├── package.json
│   └── src/
│       ├── index.js               # Entrypoint fetch(), CORS, router y manejo centralizado de errores
│       ├── middleware/            # auth.js, csrf.js, permissions.js
│       ├── repositories/          # r2Repository.js (lectura/escritura JSON, ETag/versión, media, backups)
│       ├── services/              # crypto.js, audit.js, integrity.js, backup.js
│       ├── utils/                 # response.js, errors.js, id.js, validation.js
│       └── modules/               # auth, dashboard, properties, clients, interested, operations,
│                                  # visits, tasks, finances, documents, reports, users, settings
└── docs/
    ├── architecture.md
    ├── data-model.md
    ├── business-logic.md
    └── changelog.md
```

## 4. Estrategia de persistencia y concurrencia en R2

Dado que Cloudflare R2 es un almacenamiento de objetos sin transacciones ACID:

1. **Almacenamiento por entidad**:
   - Cada registro individual se guarda en `data/{entity}/items/{id}.json` con un campo `version` (entero incremental) y `updatedAt`.
   - Un índice liviano `data/{entity}/index.json` mantiene los resúmenes necesarios para listados rápidos, filtros y búsquedas sin leer todos los objetos individuales.
2. **Control de concurrencia optimista (Optimistic Locking)**:
   - Toda escritura condicional utiliza `onlyIf: { etagMatches }` de R2 (cuando el objeto ya existe) y verifica `version` cuando el cliente envía `expectedVersion`.
   - Ante colisión de escritura (`412 Precondition Failed` / `409 Conflict`), se reintenta la actualización del índice de forma controlada o se informa el conflicto al cliente para evitar sobrescrituras silenciosas.
3. **Respaldo y auditoría**:
   - Cada operación relevante registra una entrada en el log de auditoría (`data/audit/log.json`).
   - El módulo de Configuración permite generar y restaurar copias de seguridad instantáneas en `backups/{timestamp}.json`.

## 5. Seguridad

- **Contraseñas**: hash seguro con **PBKDF2-SHA256** (100.000 iteraciones, salt aleatorio de 16 bytes por usuario) mediante Web Crypto API.
- **Sesiones**: tokens aleatorios de 256 bits almacenados en R2 (`data/sessions/{tokenHash}.json`), entregados en cookie `HttpOnly; Secure; SameSite=Lax` (con fallback adaptable a `localhost` en desarrollo).
- **Protección CSRF**: patrón Double Submit / token vinculado a la sesión enviado en header `X-CSRF-Token` para todo método mutador (`POST`, `PUT`, `PATCH`, `DELETE`).
- **Autorización (RBAC)**: verificación de permisos por módulo y acción en el backend antes de ejecutar cualquier controlador.
- **Validación de archivos**: verificación de MIME type permitido, extensión y tamaño máximo (10 MB imágenes, 50 MB videos, 15 MB documentos) antes de almacenar en R2.

