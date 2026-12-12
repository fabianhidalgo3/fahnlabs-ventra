# Feature Specification: Seguridad para producción

**Feature Branch**: `001-seguridad-produccion`
**Created**: 2026-12-09
**Status**: In progress
**Input**: "Corregir los hallazgos de seguridad antes de subir Ventra a producción; que no me hackeen
pagos." Revisión completa de `api/src` (todos los módulos) registrada en
`.specify/memory/seguridad.md`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Nadie toma control de otros negocios (Priority: P1)

Como dueño de la plataforma, necesito que el administrador de un negocio no pueda convertirse en
SUPERADMIN ni leer o modificar datos de otro negocio.

**Why this priority**: hoy un ADMIN puede crearse un SUPERADMIN y editar promociones y lotes de
otros negocios; es la toma de control total del sistema.

**Independent Test**: con el usuario ADMIN de "FHAN Market", intentar (a) crear un usuario
SUPERADMIN, (b) editar una promoción de "Almacén Las Rosas", (c) borrar un lote de otro negocio,
(d) vender al fiado a un cliente de otro negocio. Las cuatro deben fallar.

**Acceptance Scenarios**:

1. **Given** un ADMIN, **When** crea o edita un usuario con rol SUPERADMIN, **Then** recibe 400 y no se crea.
2. **Given** un ADMIN del negocio A, **When** pide, edita o borra una promoción del negocio B, **Then** recibe 404.
3. **Given** un usuario del negocio A, **When** lista, crea o borra lotes de un producto del negocio B, **Then** recibe 404.
4. **Given** una venta al fiado, **When** el `customerId` es de otro negocio, **Then** recibe 404 y no se registra la venta.
5. **Given** un ADMIN, **When** sube la foto de un producto de otro negocio, **Then** recibe 404 y no se escribe ningún archivo.
6. **Given** un usuario que no es SUPERADMIN, **When** pide el estado o reinicia WhatsApp, **Then** recibe 403 (el QR de vinculación no se expone).

---

### User Story 2 — Los montos los decide el servidor (Priority: P1)

Como dueño de un negocio, necesito que un vendedor no pueda dejar una venta en $0 ni manipular
stock o abonos para esconder un faltante de caja.

**Independent Test**: como VENDEDOR, vender con un descuento manual del 50 %; debe rechazarse.
Como ADMIN, el mismo descuento se acepta.

**Acceptance Scenarios**:

1. **Given** un VENDEDOR, **When** aplica un descuento manual mayor a `MAX_DESCUENTO_VENDEDOR_PCT` (10 % por defecto) del bruto, **Then** recibe 400.
2. **Given** dos ventas simultáneas del último producto en stock, **When** se procesan, **Then** solo una se concreta y el stock nunca queda negativo.
3. **Given** dos abonos simultáneos que juntos superan la deuda, **When** se procesan, **Then** solo se acepta lo que cabe en la deuda.
4. **Given** un VENDEDOR, **When** cierra un conteo de inventario aplicando el stock, **Then** recibe 403.
5. **Given** cualquier cuerpo de petición con tipos o rangos inválidos (cantidades no enteras, montos negativos, precios ≤ 0), **Then** recibe 400.

---

### User Story 3 — La API resiste ataques comunes (Priority: P1)

**Acceptance Scenarios**:

1. **Given** que falta `JWT_SECRET` o tiene menos de 32 caracteres, **When** arranca la API, **Then** se niega a arrancar.
2. **Given** más de 10 intentos de login por minuto desde una IP, **Then** responde 429.
3. **Given** un token válido de un usuario desactivado o cuyo negocio fue desactivado, **When** llama a la API, **Then** recibe 401; un cambio de rol rige desde la siguiente petición.
4. **Given** una boleta emitida, **When** alguien prueba URLs con otros folios, **Then** no puede descargarlas (el nombre lleva un UUID); el enlace compartido por WhatsApp sigue funcionando.
5. **Given** un archivo subido de más de 10 MB, **Then** recibe 413.
6. El token por query (`?token=`) solo se acepta en las imágenes de código de barras y QR.

### Edge Cases

- Boletas ya emitidas con nombre `boleta-{folio}.pdf`: se renombran con `api/prisma/fix-boleta-paths.js`.
- La API sin `CORS_ORIGIN` mantiene el comportamiento actual (desarrollo); en producción se define.

## Requirements *(mandatory)*

- **FR-001**: Los roles asignables por un ADMIN son solo ADMIN y VENDEDOR.
- **FR-002**: Todo acceso por ID (promociones, lotes, productos, clientes, ventas) filtra por `businessId`, incluidos los IDs enlazados (`categoryId`, `productIds`, `customerId`).
- **FR-003**: `JWT_SECRET` obligatorio (32+ caracteres), leído con `ConfigService`.
- **FR-004**: Límite de peticiones global (300/min por IP) y en login (10/min); `helmet`; CORS desde `CORS_ORIGIN`.
- **FR-005**: El guard JWT confirma en la base que el usuario y su negocio siguen activos y toma el rol desde la base.
- **FR-006**: Todo `@Body()` se valida con una clase DTO.
- **FR-007**: Descuento manual del VENDEDOR con tope configurable; ADMIN hasta el bruto.
- **FR-008**: Descuento de stock y abonos sin carreras (actualización condicional / transacción serializable).
- **FR-009**: Boletas con nombre no adivinable; uploads con tamaño máximo.
- **FR-010**: WhatsApp solo para SUPERADMIN; cierre de conteos con ajuste de stock solo ADMIN.
- **FR-011**: Importación y ajuste masivo de precios: precios enteros > 0; porcentaje entre −90 y +500.

## Success Criteria *(mandatory)*

- **SC-001**: Los 17 hallazgos de `.specify/memory/seguridad.md` quedan cerrados o con una mitigación documentada.
- **SC-002**: `npm run build` de la API sin errores.
- **SC-003**: Los escenarios de aceptación de las tres historias se verifican con la API corriendo antes del despliegue.
