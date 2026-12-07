# Changelog

## [1.1.0] - 2026-12-06

### Agregado
- Arquitectura de hidratación inicial en memoria (`GET /api/bootstrap` en `worker/src/modules/bootstrap/index.js` + `frontend/assets/js/core/localStore.js`): carga única de índices livianos al abrir la app para navegación, búsqueda y filtros en 0 ms, con sincronización automática contra Worker + R2 en cada escritura y al volver a la pestaña.
- Caché en memoria con invalidación inmediata en `worker/src/repositories/r2Repository.js` y Edge Cache CDN (`caches.default`) para fotografías de propiedades.
- Script `worker/scripts/sync-property-data.js` para cargar precios, monedas, ubicaciones, superficies, características y descripciones reales desde `frontend/assets/Descripciones y Precios Propiedades` sobre las propiedades existentes en R2 vía `PUT /api/properties/:id`.
- Botón de **WhatsApp Web** con ícono SVG original en **Clientes** y en la pestaña **Propietario** de la ficha de propiedad.
- Pestañas interactivas completas en la ficha de propiedad (`frontend/assets/js/modules/properties/detail-tabs.js`): gestión directa de propietario (asignar existente, crear y asignar, editar, cambiar y desvincular), interesados (crear, vincular, registrar seguimiento y desvincular), visitas (programar, cambiar estado rápido, editar y eliminar), documentación (subir a R2, descargar y eliminar), nueva operación vinculada y notas manuales en historial (`POST /api/properties/:id/history`).
- Carga de documentación adjunta directamente desde el modal de **Nueva propiedad** (y edición) en `frontend/assets/js/modules/properties/index.js`, almacenando archivos en R2 vía `/api/documents`.
- Script idempotente `worker/scripts/import-properties.js` para importar propiedades desde `frontend/assets/Propiedades` utilizando los endpoints reales del Worker (`POST /api/properties` y `POST /api/properties/:id/media`), seleccionando únicamente 2 fotografías por inmueble (priorizando imágenes con `portada` como foto principal) y extrayendo descripciones reales de archivos `.docx` cuando existen.

### Modificado
- Acceso directo sin pantalla de login ni cierre de sesión en `worker/src/index.js`, `worker/src/modules/auth/index.js` y `frontend/assets/js/app.js`, inicializando automáticamente el usuario administrador por defecto en R2.

## [1.0.0] - 2026-12-04

### Agregado
- Documentación técnica completa (`architecture.md`, `data-model.md`, `business-logic.md`, `README.md`).
- Backend en Cloudflare Workers con persistencia real en Cloudflare R2 (JSON + archivos multimedia/documentos).
- Control de concurrencia optimista con ETags y versiones, registro de auditoría y copias de seguridad en R2.
- Autenticación con hash PBKDF2-SHA256, sesiones en cookies `HttpOnly`, protección CSRF y control de permisos RBAC.
- API RESTful completa para: Auth, Dashboard, Propiedades (con gestión multimedia), Clientes, Interesados, Operaciones, Visitas/Calendario, Tareas, Finanzas, Documentación, Reportes, Usuarios y Configuración.
- Frontend SPA en HTML5, CSS3 vanilla y JavaScript ES6+ con Design System propio (paleta monocromática `#080808` / `#141414` / `#FFFFFF` / `#F5F5F5`).
- Módulo de Propiedades con vista principal en tarjetas visuales responsive con fotografías, filtros combinables, subida múltiple con vista previa/reordenamiento/foto principal y ficha completa en 7 pestañas.
- Vistas de Operaciones (Pipeline y Lista), Calendario (Mensual, Semanal, Diario), Clientes, Interesados, Tareas, Finanzas, Documentación, Reportes y Configuración.

