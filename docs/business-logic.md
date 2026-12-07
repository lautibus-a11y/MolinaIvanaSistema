# Reglas de Negocio e Integridad

Este documento define las reglas obligatorias aplicadas en el Cloudflare Worker.

## 1. Propiedades y estados comerciales

Estados válidos: `borrador`, `disponible`, `reservada`, `vendida`, `alquilada`, `suspendida`, `retirada`.

### Reglas
1. **Propiedad vendida**: una vez en estado `vendida`, no puede volver a mostrarse como disponible ni asociarse a nuevas operaciones activas de venta o alquiler, salvo reapertura administrativa explícita con motivo registrado en historial.
2. **Propiedad alquilada**: no puede ofrecerse como disponible para alquiler ni crearse una nueva operación activa de alquiler mientras permanezca `alquilada`.
3. **Propiedad reservada**: pasar una propiedad a estado `reservada` requiere contar con una operación activa asociada (en estado `reservada` o en curso) o crear la reserva desde el módulo de Operaciones.
4. **Historial inmutable**: toda modificación relevante (cambio de estado, cambio de precio, cambio de propietario o agente) añade una entrada al arreglo `history` de la propiedad sin perder registros previos.
5. **Fotografía principal**: al subir la primera imagen de una propiedad, se marca automáticamente como principal (`isPrimary: true`). Si se elimina la imagen principal, la primera restante pasa a ser principal. Si no hay imágenes, el frontend muestra un placeholder consistente.

## 2. Operaciones

Estados válidos:
`nuevo_contacto` -> `contactado` -> `visita_realizada` -> `oferta_presentada` -> `en_negociacion` -> `reservada` -> `concretada` / `cancelada`.

### Reglas
1. **Sincronización con propiedad**:
   - Al pasar una operación a `reservada`, la propiedad asociada pasa automáticamente a `reservada` (si estaba `disponible`), registrando el evento en el historial de la propiedad.
   - Al pasar una operación a `concretada`:
     - Si `operationType === 'venta'`, la propiedad pasa a `vendida`.
     - Si `operationType === 'alquiler'`, la propiedad pasa a `alquilada`.
     - Se registra `closeDate` si no estaba informada.
   - Al pasar una operación a `cancelada`: **NO** cambia automáticamente el estado de la propiedad sin validar la situación comercial. El backend informa si existen otras operaciones activas o reservas y permite al usuario decidir explícitamente si liberar la propiedad a `disponible`.
2. **Validación al crear operación**:
   - No se puede abrir una nueva operación sobre una propiedad `vendida`.
   - No se puede abrir una nueva operación de alquiler sobre una propiedad `alquilada`.
   - Se verifica que `propertyId`, `clientId` y (si existe) `ownerId` existan realmente en R2.
3. **Historial de estados**: cada cambio de estado se guarda en `statusHistory` con usuario, fecha, estado anterior, estado nuevo y nota.

## 3. Clientes e Interesados

1. **Sin duplicación**: un mismo cliente puede tener múltiples roles (`propietario`, `comprador`, `inquilino`, `vendedor`, `garante`, `otro`) en un único registro. Se valida unicidad de DNI cuando se informa.
2. **Relación múltiple**: un interesado puede vincularse a múltiples propiedades (`propertyIds`) y opcionalmente a un registro de `clientId`.
3. **Seguimientos**: cada contacto registrado en un interesado agrega una entrada a `contactHistory` y actualiza `lastContactAt`.

## 4. Integridad referencial y eliminaciones

Antes de eliminar una entidad, el Worker verifica referencias activas para evitar referencias rotas:

- **Eliminar Propiedad**:
  - Bloqueado si posee operaciones activas (`!['cancelada', 'concretada'].includes(status)`) o históricas si no se confirma; si tiene operaciones históricas, se bloquea la eliminación para preservar el historial comercial y se recomienda cambiar el estado a `retirada`.
  - Si no tiene operaciones, se eliminan sus referencias en `interested.propertyIds`, sus archivos multimedia en R2 y se verifica si hay visitas/documentos asociados.
- **Eliminar Cliente**:
  - Bloqueado si es propietario de alguna propiedad existente o participa en alguna operación registrada.
- **Eliminar Usuario**:
  - Bloqueado si es el último usuario `admin` activo del sistema o si intenta eliminarse a sí mismo.

## 5. Control de concurrencia

- Toda actualización de registro soporta `expectedVersion`. Si la versión en R2 difiere, el Worker responde `409 Conflict` indicando que el registro fue modificado por otro usuario.
- Las escrituras en R2 usan condiciones `onlyIf: { etagMatches }` para prevenir sobrescrituras simultáneas.

