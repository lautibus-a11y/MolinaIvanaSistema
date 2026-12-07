# Modelo de Datos (JSON en Cloudflare R2)

Todas las entidades utilizan identificadores únicos prefijados (ej. `prop_...`, `cli_...`, `op_...`), timestamps ISO 8601 (`createdAt`, `updatedAt`) y control de versión entero (`version`).

## Estructura en R2

```text
INMO_BUCKET/
├── data/
│   ├── properties/      # index.json + items/{id}.json
│   ├── clients/         # index.json + items/{id}.json
│   ├── interested/      # index.json + items/{id}.json
│   ├── operations/      # index.json + items/{id}.json
│   ├── visits/          # index.json + items/{id}.json
│   ├── tasks/           # index.json + items/{id}.json
│   ├── finances/        # index.json + items/{id}.json
│   ├── documents/       # index.json + items/{id}.json
│   ├── users/           # index.json + items/{id}.json
│   ├── sessions/        # {tokenHash}.json
│   ├── settings/        # agency.json, roles.json, counters.json
│   └── audit/           # log.json
├── media/
│   ├── properties/{propertyId}/{mediaId}.{ext}
│   └── documents/{documentId}/{filename}
└── backups/
    └── backup-{timestamp}.json
```

## Entidades principales

### 1. Property (`properties`)
```json
{
  "id": "prop_xxx",
  "code": "PROP-0001",
  "title": "Departamento 3 ambientes con balcón",
  "type": "departamento",
  "operationType": "venta",
  "price": 145000,
  "currency": "USD",
  "rentPrice": null,
  "rentCurrency": "ARS",
  "address": "Av. Libertador 2450",
  "city": "Buenos Aires",
  "province": "CABA",
  "totalArea": 82,
  "coveredArea": 74,
  "rooms": 3,
  "bedrooms": 2,
  "bathrooms": 2,
  "garage": true,
  "features": ["Balcón", "Luminoso", "Seguridad 24hs"],
  "description": "Descripción detallada del inmueble...",
  "photos": [
    {
      "id": "med_xxx",
      "key": "media/properties/prop_xxx/med_xxx.jpg",
      "filename": "living.jpg",
      "mimeType": "image/jpeg",
      "size": 245000,
      "isPrimary": true,
      "order": 0,
      "uploadedAt": "2026-01-10T10:00:00.000Z"
    }
  ],
  "videos": [],
  "ownerId": "cli_xxx",
  "agentId": "usr_xxx",
  "status": "disponible",
  "history": [
    {
      "date": "2026-01-10T10:00:00.000Z",
      "userId": "usr_xxx",
      "action": "created",
      "detail": "Propiedad creada con estado disponible"
    }
  ],
  "version": 1,
  "createdAt": "2026-01-10T10:00:00.000Z",
  "updatedAt": "2026-01-10T10:00:00.000Z"
}
```
- `type`: `casa`, `departamento`, `ph`, `terreno`, `local`, `oficina`, `galpon`, `campo`, `cochera`, `otro`.
- `operationType`: `venta`, `alquiler`, `ambas`.
- `status`: `borrador`, `disponible`, `reservada`, `vendida`, `alquilada`, `suspendida`, `retirada`.

### 2. Client (`clients`)
```json
{
  "id": "cli_xxx",
  "fullName": "María González",
  "dni": "32456789",
  "phone": "+54 11 4567-8900",
  "whatsapp": "+54 9 11 4567-8900",
  "email": "maria@ejemplo.com",
  "address": "Cabildo 1200, CABA",
  "roles": ["propietario", "comprador"],
  "notes": "Prefiere contacto por WhatsApp",
  "history": [],
  "version": 1,
  "createdAt": "...",
  "updatedAt": "..."
}
```
- `roles`: array no vacío con valores de `propietario`, `comprador`, `inquilino`, `vendedor`, `garante`, `otro`.

### 3. Interested (`interested`)
```json
{
  "id": "int_xxx",
  "clientId": "cli_xxx",
  "fullName": "Carlos Pérez",
  "phone": "...",
  "email": "...",
  "operationType": "venta",
  "budgetMin": 100000,
  "budgetMax": 160000,
  "currency": "USD",
  "desiredLocation": "Palermo, Belgrano",
  "desiredType": "departamento",
  "desiredFeatures": "2 dormitorios, balcón, cochera",
  "propertyIds": ["prop_xxx"],
  "agentId": "usr_xxx",
  "status": "activo",
  "nextFollowUp": "2026-01-20",
  "notes": "...",
  "contactHistory": [
    {
      "id": "cnt_xxx",
      "date": "...",
      "userId": "usr_xxx",
      "channel": "whatsapp",
      "summary": "Se enviaron 2 opciones"
    }
  ],
  "version": 1,
  "createdAt": "...",
  "updatedAt": "..."
}
```

### 4. Operation (`operations`)
```json
{
  "id": "op_xxx",
  "code": "OP-0001",
  "propertyId": "prop_xxx",
  "clientId": "cli_comprador",
  "ownerId": "cli_propietario",
  "agentId": "usr_xxx",
  "operationType": "venta",
  "status": "en_negociacion",
  "agreedPrice": 140000,
  "currency": "USD",
  "commissionPercent": 3,
  "commissionAmount": 4200,
  "startDate": "2026-01-12",
  "expectedCloseDate": "2026-02-15",
  "closeDate": null,
  "notes": "...",
  "statusHistory": [
    {
      "from": null,
      "to": "nuevo_contacto",
      "date": "...",
      "userId": "usr_xxx",
      "note": "Inicio de operación"
    }
  ],
  "version": 1,
  "createdAt": "...",
  "updatedAt": "..."
}
```
- `status`: `nuevo_contacto`, `contactado`, `visita_realizada`, `oferta_presentada`, `en_negociacion`, `reservada`, `concretada`, `cancelada`.

### 5. Visit (`visits`)
```json
{
  "id": "vis_xxx",
  "title": "Visita a PROP-0001",
  "eventType": "visita",
  "propertyId": "prop_xxx",
  "clientId": "cli_xxx",
  "agentId": "usr_xxx",
  "date": "2026-01-18",
  "startTime": "15:00",
  "endTime": "16:00",
  "status": "programada",
  "notes": "Confirmar 2 horas antes",
  "version": 1,
  "createdAt": "...",
  "updatedAt": "..."
}
```
- `eventType`: `visita`, `reunion`, `firma`, `tasacion`, `otro`.
- `status`: `programada`, `realizada`, `cancelada`, `reprogramada`.

### 6. Task (`tasks`)
```json
{
  "id": "tsk_xxx",
  "title": "Solicitar informe de dominio",
  "description": "...",
  "assigneeId": "usr_xxx",
  "dueDate": "2026-01-19",
  "priority": "alta",
  "status": "pendiente",
  "relatedType": "operation",
  "relatedId": "op_xxx",
  "version": 1,
  "createdAt": "...",
  "updatedAt": "..."
}
```
- `priority`: `baja`, `media`, `alta`, `urgente`.
- `status`: `pendiente`, `en_progreso`, `completada`, `cancelada`.

### 7. Finance (`finances`)
```json
{
  "id": "fin_xxx",
  "type": "ingreso",
  "category": "comision",
  "amount": 4200,
  "currency": "USD",
  "date": "2026-02-15",
  "description": "Comisión venta PROP-0001",
  "operationId": "op_xxx",
  "propertyId": "prop_xxx",
  "clientId": "cli_xxx",
  "paymentMethod": "transferencia",
  "status": "confirmado",
  "version": 1,
  "createdAt": "...",
  "updatedAt": "..."
}
```
- `type`: `ingreso`, `egreso`.
- `category`: `comision`, `honorario`, `alquiler`, `gasto_operativo`, `liquidacion`, `impuesto`, `otro`.

### 8. Document (`documents`)
```json
{
  "id": "doc_xxx",
  "title": "Escritura PROP-0001",
  "category": "escritura",
  "filename": "escritura.pdf",
  "key": "media/documents/doc_xxx/escritura.pdf",
  "mimeType": "application/pdf",
  "size": 524288,
  "propertyId": "prop_xxx",
  "clientId": "cli_xxx",
  "operationId": null,
  "expirationDate": null,
  "notes": "...",
  "uploadedBy": "usr_xxx",
  "version": 1,
  "createdAt": "...",
  "updatedAt": "..."
}
```
- `category`: `escritura`, `contrato`, `reserva`, `dni`, `plano`, `impuesto`, `tasacion`, `otro`.

### 9. User (`users`) & Roles (`settings/roles.json`)
- Roles por defecto: `admin` (acceso total), `gerente` (gestión completa excepto configuración crítica), `agente` (gestión comercial y operativa), `administrativo` (finanzas, documentación y consulta).
- Cada rol posee un mapa explícito de permisos `modulo:accion` editable desde Configuración.

