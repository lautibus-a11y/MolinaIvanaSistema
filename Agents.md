# PROMPT — Desarrollo de Sistema Integral de Gestión Inmobiliaria

## 1. Rol y objetivo

Actuá como un ingeniero de software senior especializado en arquitectura de aplicaciones web, diseño de sistemas administrativos y desarrollo frontend.

Tu objetivo es diseñar y desarrollar un **Sistema Integral de Gestión Inmobiliaria**, destinado a administrar las operaciones internas de una inmobiliaria.

El sistema debe ser funcional, responsive, intuitivo, profesional y escalable, sin caer en sobreingeniería.

No quiero una demostración visual ni un prototipo estático. Necesito una aplicación funcional, con lógica de negocio real, persistencia de datos y operaciones CRUD completas.

## 2. Stack tecnológico obligatorio

Utilizar exclusivamente:

- HTML5.
- CSS3 vanilla.
- JavaScript vanilla (ES6+).
- Cloudflare Pages para alojar el frontend.
- Cloudflare Workers para implementar la API y la lógica de negocio.
- Cloudflare R2 para almacenar archivos JSON, imágenes, documentos y otros recursos.

### Restricciones

- No utilizar React, Vue, Angular ni otros frameworks frontend.
- No utilizar Tailwind, Bootstrap ni frameworks CSS.
- No utilizar Supabase, Firebase ni bases de datos SQL.
- No utilizar servicios externos de almacenamiento de datos.
- No introducir dependencias innecesarias.
- Evitar librerías externas cuando la funcionalidad pueda resolverse razonablemente con JavaScript vanilla.
- Mantener el código nativo, modular y fácil de comprender.

La persistencia principal debe realizarse mediante archivos JSON almacenados en R2.

## 3. Arquitectura del proyecto

Implementar una arquitectura modular por capas, con separación clara de responsabilidades.

Priorizar:

- Alta cohesión.
- Bajo acoplamiento.
- Separación de responsabilidades.
- Reutilización de código.
- Mantenibilidad.
- Escalabilidad progresiva.

### Estructura inicial propuesta

```text
inmobiliaria/
│
├── frontend/
│   ├── index.html
│   ├── assets/
│   │   ├── css/
│   │   │   ├── main.css
│   │   │   ├── variables.css
│   │   │   ├── layout.css
│   │   │   ├── components.css
│   │   │   └── modules/
│   │   ├── js/
│   │   │   ├── app.js
│   │   │   ├── core/
│   │   │   ├── services/
│   │   │   ├── components/
│   │   │   ├── utils/
│   │   │   └── modules/
│   │   │       ├── dashboard/
│   │   │       ├── properties/
│   │   │       ├── clients/
│   │   │       ├── interested/
│   │   │       ├── operations/
│   │   │       ├── calendar/
│   │   │       ├── visits/
│   │   │       ├── tasks/
│   │   │       ├── finances/
│   │   │       ├── documents/
│   │   │       ├── reports/
│   │   │       └── settings/
│   │   └── images/
│   └── _redirects/
│
├── worker/
│   ├── src/
│   │   ├── index.js
│   │   ├── routes/
│   │   ├── middleware/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── validators/
│   │   ├── utils/
│   │   └── modules/
│   │       ├── properties/
│   │       ├── clients/
│   │       ├── operations/
│   │       ├── visits/
│   │       ├── tasks/
│   │       ├── finances/
│   │       ├── documents/
│   │       └── users/
│   └── wrangler.toml
│
├── docs/
│   ├── architecture.md
│   ├── business-logic.md
│   ├── data-model.md
│   └── changelog.md
│
└── README.md
```

Esta estructura es una propuesta inicial. Podés modificarla si encontrás una alternativa más sencilla y coherente, siempre que mantengas la separación por módulos y responsabilidades.

No crear carpetas, archivos o capas vacías sin necesidad real.

## 4. Principios de programación obligatorios

### SOLID

Aplicar los principios SOLID cuando aporten valor real:

- Responsabilidad única.
- Abierto/cerrado.
- Sustitución de Liskov cuando corresponda.
- Segregación de interfaces.
- Inversión de dependencias cuando sea conveniente.

No forzar patrones orientados a objetos donde una solución funcional más sencilla sea suficiente.

### Clean Code

- Nombres descriptivos.
- Funciones pequeñas y enfocadas.
- Código legible.
- Evitar funciones excesivamente extensas.
- Evitar lógica duplicada.
- Evitar variables y funciones innecesarias.
- Manejo consistente de errores.

### DRY

No duplicar lógica de negocio, validaciones, componentes ni funciones reutilizables.

### KISS

Elegir siempre la solución más sencilla que resuelva correctamente el problema.

### Alta cohesión y bajo acoplamiento

Cada módulo debe ser responsable de su propia lógica.

Los módulos deben comunicarse mediante interfaces y servicios claramente definidos, evitando dependencias circulares.

### Separación de responsabilidades

Mantener separadas:

- Presentación.
- Lógica de interfaz.
- Lógica de negocio.
- Acceso a datos.
- Validaciones.
- Comunicación con la API.

El frontend no debe contener reglas críticas de negocio ni manipular directamente los archivos almacenados en R2.

## 5. Diseño visual y experiencia de usuario

Crear una interfaz administrativa premium, minimalista, elegante y profesional.

### Identidad visual

Paleta principal:

- Negro profundo: #080808.
- Negro secundario: #141414.
- Blanco: #FFFFFF.
- Blanco degradado: #F5F5F5.
- Gris secundario: #858585.
- Gris claro: #E5E5E5.
- Gris oscuro: #292929.

Utilizar degradados sutiles entre negro y grises oscuros, y entre blanco y grises claros.

No utilizar colores saturados ni una estética excesivamente futurista.

### Características visuales

- Diseño limpio y ordenado.
- Sidebar lateral de navegación.
- Barra superior con información del usuario.
- Dashboard con indicadores.
- Tarjetas visuales.
- Tablas profesionales.
- Formularios bien organizados.
- Modales para operaciones puntuales.
- Estados visuales claramente identificables.
- Iconografía SVG.
- Tipografía moderna y legible.
- Espaciado consistente.
- Bordes discretos.
- Sombras suaves.
- Radios moderados, sin abusar de los bordes redondeados.

### Responsive

La aplicación debe funcionar correctamente en:

- Computadoras.
- Tablets.
- Celulares.

Priorizar la experiencia de escritorio, sin descuidar la utilización móvil.

## 6. Módulos funcionales

### A. Dashboard

Panel principal con:

- Total de propiedades.
- Propiedades disponibles.
- Propiedades reservadas.
- Propiedades vendidas.
- Propiedades alquiladas.
- Total de clientes.
- Interesados activos.
- Visitas próximas.
- Operaciones en curso.
- Tareas pendientes.
- Alertas importantes.

Los indicadores deben obtenerse de los datos reales del sistema.

### B. Propiedades

Este será el módulo central y uno de los más importantes de toda la aplicación.

**La visualización principal de propiedades debe realizarse mediante CARDS o TARJETAS VISUALES CON IMÁGENES.**

No quiero que la vista principal sea una tabla tradicional.

#### Vista de propiedades: cards

Cada propiedad debe representarse mediante una tarjeta visual que permita identificar rápidamente el inmueble mediante su fotografía principal.

Cada card debe incluir:

- Fotografía principal de la propiedad.
- Código interno.
- Título o nombre de la propiedad.
- Ubicación.
- Tipo de inmueble.
- Tipo de operación: venta o alquiler.
- Precio y moneda.
- Estado comercial.
- Cantidad de ambientes o dormitorios.
- Acceso a la ficha completa.

La imagen debe ocupar una parte destacada de la tarjeta, con una proporción visual consistente entre todas las propiedades.

Los textos deben estar correctamente jerarquizados.

El precio y el estado comercial deben poder identificarse rápidamente.

Agregar acciones rápidas para:

- Ver propiedad.
- Editar.
- Cambiar estado.
- Eliminar.

#### Organización visual

Implementar:

- Grid responsive de tarjetas.
- Tres o cuatro columnas en pantallas grandes, según el espacio disponible.
- Dos columnas en tablets cuando corresponda.
- Una columna en celulares.
- Espaciado consistente.
- Imágenes con dimensiones uniformes.
- Recorte de imágenes sin deformarlas.
- Estados visuales mediante etiquetas discretas.

#### Funcionalidades

Permitir:

- Crear propiedades.
- Editar propiedades.
- Consultar propiedades.
- Eliminar propiedades con confirmación.
- Buscar por código, dirección o título.
- Filtrar por tipo, operación, ubicación y estado.
- Ordenar resultados.
- Cambiar entre diferentes criterios de visualización cuando sea útil.
- Subir fotografías y videos.
- Seleccionar fotografía principal.
- Asociar propietarios.
- Consultar historial.

#### Ficha individual de propiedad

Cada propiedad debe contener:

- Identificador único.
- Título.
- Tipo de inmueble.
- Tipo de operación: venta, alquiler o ambas.
- Precio.
- Moneda.
- Dirección.
- Localidad.
- Provincia.
- Superficie total.
- Superficie cubierta.
- Ambientes.
- Dormitorios.
- Baños.
- Cochera.
- Características adicionales.
- Descripción.
- Fotografías.
- Videos.
- Propietario asociado.
- Agente responsable.
- Estado comercial.
- Fecha de creación.
- Última modificación.

La ficha debe organizarse mediante pestañas:

- Información general.
- Multimedia.
- Propietario.
- Interesados.
- Visitas.
- Documentación.
- Historial.

#### Gestión de imágenes

Las imágenes deben almacenarse en Cloudflare R2.

Cada propiedad debe poder tener múltiples fotografías.

Implementar:

- Subida múltiple.
- Vista previa antes de guardar.
- Selección de imagen principal.
- Eliminación de fotografías.
- Reordenamiento de imágenes.
- Carga optimizada.
- Miniaturas para las cards.
- Visualización ampliada en la ficha de propiedad.

La card debe utilizar siempre la fotografía principal configurada para esa propiedad.

Si no existe fotografía, mostrar un placeholder profesional y consistente.

No utilizar imágenes aleatorias que puedan representar incorrectamente un inmueble.

#### Estados comerciales

- Borrador.
- Disponible.
- Reservada.
- Vendida.
- Alquilada.
- Suspendida.
- Retirada.

IMPORTANTE: No implementar administración de publicaciones en portales inmobiliarios, redes sociales ni canales de marketing.

### C. Clientes

Administrar los contactos de la inmobiliaria.

Cada cliente puede tener uno o varios roles:

- Propietario.
- Comprador.
- Inquilino.
- Vendedor.
- Garante.
- Otro.

Datos:

- Nombre y apellido.
- DNI o identificación.
- Teléfono.
- WhatsApp.
- Correo electrónico.
- Dirección.
- Observaciones.
- Fecha de registro.
- Historial de actividad.

Una misma persona puede tener varios roles sin duplicar su registro.

### D. Interesados

Gestionar personas que buscan una propiedad.

Permitir:

- Registrar interesados.
- Asociar propiedades de interés.
- Registrar presupuesto.
- Definir tipo de operación.
- Indicar ubicación deseada.
- Registrar características buscadas.
- Agregar observaciones.
- Programar seguimientos.
- Consultar historial de contacto.

Un interesado debe poder relacionarse con varias propiedades.

### E. Operaciones

Administrar negociaciones de compraventa y alquiler.

Estados:

- Nuevo contacto.
- Contactado.
- Visita realizada.
- Oferta presentada.
- En negociación.
- Reservada.
- Concretada.
- Cancelada.

Registrar:

- Propiedad.
- Cliente interesado.
- Propietario.
- Agente responsable.
- Tipo de operación.
- Precio acordado.
- Comisión.
- Fechas.
- Observaciones.
- Documentación relacionada.

Conservar el historial de cambios de estado.

### F. Calendario y visitas

Calendario general con vistas:

- Mensual.
- Semanal.
- Diaria.

Permitir:

- Crear eventos.
- Programar visitas.
- Asociar propiedad.
- Asociar clientes.
- Asignar responsable.
- Registrar fecha y hora.
- Agregar observaciones.
- Cambiar estado.

Estados de visitas:

- Programada.
- Realizada.
- Cancelada.
- Reprogramada.

### G. Tareas

Sistema de seguimiento interno.

Cada tarea debe permitir:

- Título.
- Descripción.
- Responsable.
- Fecha de vencimiento.
- Prioridad.
- Estado.
- Relación con propiedad, cliente u operación.

Estados:

- Pendiente.
- En progreso.
- Completada.
- Cancelada.

### H. Finanzas

Control administrativo interno.

Permitir registrar:

- Ingresos.
- Egresos.
- Comisiones.
- Honorarios.
- Gastos operativos.
- Liquidaciones.

Incluir filtros por fecha, categoría y operación.

No desarrollar un sistema contable complejo.

### I. Documentación

Administrar documentos digitales.

Permitir:

- Subir archivos.
- Descargar archivos.
- Clasificar documentos.
- Asociarlos a propiedades.
- Asociarlos a clientes.
- Asociarlos a operaciones.
- Registrar fechas de vencimiento.

Los archivos deben almacenarse en R2 y sus referencias en JSON.

### J. Reportes

Generar información basada en los datos reales:

- Propiedades por estado.
- Propiedades por tipo.
- Operaciones concretadas.
- Operaciones canceladas.
- Comisiones.
- Ingresos y egresos.
- Actividad de agentes.

### K. Configuración

Administrar:

- Usuarios.
- Roles.
- Permisos.
- Datos de la inmobiliaria.
- Configuración general.
- Parámetros del sistema.

## 7. Lógica de negocio y relaciones

Diseñar las entidades para que estén correctamente relacionadas.

Relaciones principales:

- Una propiedad pertenece a un propietario.
- Un propietario puede tener varias propiedades.
- Una propiedad puede tener varios interesados.
- Un interesado puede estar relacionado con varias propiedades.
- Una propiedad puede tener múltiples visitas.
- Una visita puede relacionarse con un cliente y un agente.
- Una propiedad puede tener varias operaciones históricas.
- Una operación puede contener documentación.
- Un cliente puede participar en diferentes operaciones.
- Una tarea puede estar asociada a cualquier entidad relevante.

No duplicar información de clientes o propiedades.

Utilizar identificadores únicos y referencias entre entidades.

### Reglas importantes

- Una propiedad vendida no debe seguir apareciendo como disponible.
- Una propiedad alquilada no debe ofrecerse como disponible para alquiler.
- Una operación cancelada no debe modificar automáticamente el estado de la propiedad sin validar la situación comercial.
- Una propiedad reservada debe tener una operación o reserva relacionada.
- El historial de operaciones no debe perderse al modificar una propiedad.
- Eliminar una entidad no debe provocar referencias rotas en otras entidades.
- Implementar confirmaciones y validaciones antes de realizar operaciones destructivas.

## 8. Persistencia y almacenamiento

Utilizar Cloudflare R2 como almacenamiento principal.

Organizar los archivos JSON por entidad.

Ejemplo:

```text
R2/
│
├── data/
│   ├── properties/
│   ├── clients/
│   ├── interested/
│   ├── operations/
│   ├── visits/
│   ├── tasks/
│   ├── finances/
│   ├── documents/
│   ├── users/
│   └── settings/
│
├── media/
│   ├── properties/
│   ├── clients/
│   └── documents/
│
└── backups/
```

Cada entidad debe tener su identificador único.

No guardar imágenes en archivos JSON. Guardar únicamente las referencias a los objetos de R2.

### Consideraciones de integridad

R2 no proporciona transacciones de base de datos.

Implementar:

- Control de versiones de los registros.
- Validación de escrituras concurrentes.
- Identificadores únicos.
- Validación de relaciones.
- Manejo de errores.
- Copias de seguridad.
- Registro de modificaciones.
- Recuperación ante errores de escritura.

No asumir que dos escrituras simultáneas sobre un mismo archivo son seguras.

Evaluar mecanismos de coordinación cuando sean necesarios, sin introducir infraestructura compleja innecesaria.

## 9. Cloudflare Worker

El Worker será responsable de toda la lógica del backend.

Organizar endpoints RESTful por módulo.

Ejemplos:

```text
/api/auth
/api/properties
/api/clients
/api/interested
/api/operations
/api/visits
/api/tasks
/api/finances
/api/documents
/api/reports
/api/users
```

Implementar:

- Validación de entradas.
- Autenticación.
- Autorización.
- Control de permisos.
- Manejo centralizado de errores.
- Acceso a R2.
- Validación de relaciones.
- Respuestas HTTP consistentes.

No permitir acceso directo a R2 desde el navegador para operaciones administrativas.

Las credenciales y secretos nunca deben estar expuestos en el frontend.

## 10. Seguridad

Implementar:

- Inicio y cierre de sesión.
- Contraseñas almacenadas mediante hash seguro.
- Sesiones seguras.
- Cookies HttpOnly y Secure.
- Protección CSRF cuando corresponda.
- Validación de permisos en el backend.
- Protección contra archivos maliciosos.
- Límites de tamaño y tipo de archivo.
- Validación de entradas.
- Protección de endpoints.
- Registro de acciones relevantes.

No confiar en validaciones realizadas exclusivamente en JavaScript del navegador.

## 11. Documentación técnica

Mantener actualizados estos archivos:

### architecture.md
Explicar arquitectura, módulos, responsabilidades, dependencias y flujo de datos.

### business-logic.md
Documentar reglas de negocio, estados y relaciones.

### data-model.md
Documentar entidades, atributos, identificadores y relaciones.

### changelog.md
Registrar los cambios realizados en cada versión.

### README.md
Explicar instalación, configuración, desarrollo y despliegue.

## 12. Metodología de trabajo

No comenzar a desarrollar todo sin analizar primero el proyecto.

### Fase 1: Análisis

- Revisar los archivos existentes.
- Identificar tecnologías y estructura.
- Analizar dependencias.
- Identificar posibles conflictos.
- Definir arquitectura.
- Diseñar entidades y relaciones.
- Documentar reglas de negocio.

### Fase 2: Diseño

- Definir sistema visual.
- Crear estructura de navegación.
- Diseñar componentes reutilizables.
- Diseñar las cards de propiedades.
- Definir contratos de API.
- Definir estructura JSON.

### Fase 3: Desarrollo

Implementar progresivamente:

1. Arquitectura y configuración.
2. Autenticación y permisos.
3. Persistencia JSON y R2.
4. Gestión de propiedades y cards visuales.
5. Clientes e interesados.
6. Operaciones.
7. Calendario y visitas.
8. Tareas.
9. Finanzas y documentación.
10. Reportes y configuración.

### Fase 4: Pruebas

Verificar:

- Operaciones CRUD.
- Persistencia real.
- Relaciones entre entidades.
- Validaciones.
- Permisos.
- Errores de API.
- Funcionamiento responsive.
- Carga y descarga de archivos.
- Visualización de fotografías.
- Integridad de los datos.
- Escrituras concurrentes.

### Fase 5: Despliegue

Preparar el proyecto para Cloudflare Pages, Workers y R2.

Documentar las variables de entorno, bindings, configuración y procedimiento de publicación.

## 13. Reglas innegociables durante el desarrollo

1. No sobreingenierizar.
2. No crear abstracciones sin una necesidad concreta.
3. No duplicar lógica.
4. No mezclar responsabilidades.
5. No implementar funcionalidades fuera del alcance.
6. No modificar módulos funcionales sin necesidad.
7. No introducir dependencias innecesarias.
8. No dejar botones sin funcionalidad.
9. No utilizar datos ficticios como si fueran datos reales.
10. No simular persistencia utilizando solamente localStorage.
11. No comprometer la integridad de los datos.
12. No sacrificar legibilidad por reducir líneas de código.
13. No implementar módulos de marketing, redes sociales o gestión de portales inmobiliarios.
14. No reemplazar las cards de propiedades por una tabla como vista principal.

Antes de cada modificación, analizar su impacto en los módulos relacionados.

Priorizar siempre los cambios mínimos y localizados.

No realizar refactorizaciones generales cuando una modificación puntual sea suficiente.

## 14. Criterio de calidad

El resultado debe ser un software:

- Funcional.
- Estable.
- Modular.
- Seguro.
- Responsive.
- Fácil de mantener.
- Fácil de ampliar.
- Coherente con las reglas reales del negocio.
- Visualmente profesional.

La arquitectura debe ser simple y escalable, no una arquitectura empresarial innecesariamente compleja.

**Prioridad absoluta: integridad de datos, claridad de código, separación de responsabilidades y estabilidad del sistema.**

Comenzá analizando el proyecto y preparando la documentación arquitectónica. Después implementá el sistema de manera progresiva, verificando cada módulo antes de continuar.