# Tasks: Seguridad para producción

**Input**: [spec.md](spec.md), [plan.md](plan.md) · Hallazgos: `.specify/memory/seguridad.md` (H1–H17)

## Phase 1: Setup

- [x] T001 Instalar `@nestjs/throttler` y `helmet` en `api/`

## Phase 2: Foundational (bloquea todo lo demás)

- [x] T002 [H2] `JWT_SECRET` obligatorio vía `ConfigService` (`common/jwt-secret.ts`, `auth/auth.module.ts`)
- [x] T003 [H9] Guard JWT: usuario y negocio activos y rol desde la base; token por query solo en `*.png` (`auth/auth.guards.ts`)
- [x] T004 [H5] `helmet`, CORS desde `CORS_ORIGIN`, `TRUST_PROXY`, throttler global y en login (`main.ts`, `app.module.ts`, `auth/auth.controller.ts`)

## Phase 3: US1 — Nadie toma control de otros negocios (P1)

- [x] T005 [H1] Roles asignables por ADMIN: solo ADMIN y VENDEDOR (`auth/users.controller.ts`)
- [x] T006 [H10] Promociones: `get`/`update`/`remove` por negocio; `productIds` y `categoryId` del negocio (`promotions/*`)
- [x] T007 [H11] Lotes: listar, crear y borrar por negocio, con DTO (`batches/*`)
- [x] T008 [H12] Foto de producto: verificar el producto antes de escribir el archivo (`products/products.controller.ts`)
- [x] T009 [H17] `categoryId` de productos validado contra el negocio (`products/products.service.ts`)
- [x] T010 [H6] Venta al fiado: `customerId` del negocio (`sales/sales.service.ts`)
- [x] T011 [H13] WhatsApp solo SUPERADMIN (`whatsapp/whatsapp.controller.ts`)
- [x] T012 DTO en `negocios` (`negocios/negocios.controller.ts`) — validado en `negocios.service.ts` (email en minúsculas, clave mín. 8)

## Phase 4: US2 — Los montos los decide el servidor (P1)

- [x] T013 [H4] Tope de descuento manual para VENDEDOR (`sales/*`)
- [x] T014 [H7] DTO para ventas, caja y fiado (`sales/sales.controller.ts`, `cash/cash.controller.ts`, `fiado/fiado.controller.ts`) — caja y abono validados en el servicio (monto finito 0…1e9)
- [x] T015 [H8] Stock con decremento condicional (`sales/sales.service.ts`)
- [x] T016 [H8] Abono en transacción serializable (`fiado/fiado.service.ts`)
- [x] T017 [H14] Conteos: `qty` validado y cierre con ajuste solo ADMIN (`inventory/*`)
- [x] T018 [H15] Importación y ajuste masivo de precios: enteros > 0, porcentaje −90…+500 (`products/*`)

## Phase 5: US3 — Archivos y endurecimiento (P1)

- [x] T019 [H3] Boletas con nombre no adivinable + script de renombrado (`sales/dte.provider.ts`, `prisma/fix-boleta-paths.js`)
- [x] T020 [H16] Límite de 10 MB en uploads (`products`, `purchase-docs`)
- [x] T021 DTO de documentos de compra y `groupBy` de reportes validado (`purchase-docs/*`, `reports/*`)

## Phase 6: Polish

- [x] T022 `npm run build` sin errores
- [x] T023 Actualizar `.specify/memory/seguridad.md` (hallazgos cerrados) y `CONTEXTO.md` (variables nuevas)

## Phase 7: Hallazgos de las pruebas E2E (2026-12-09)

- [x] T024 Migraciones no aplicaban en base nueva (P3009): `Customer` se creaba sin `businessId` (`prisma/migrations/*multinegocio*`, `*fiado*`)
- [x] T025 Duplicados de Prisma devolvían 500 → filtro global 409/404/400 (`common/prisma-exception.filter.ts`)
- [x] T026 `/uploads` ignoraba `UPLOADS_DIR` (`main.ts`)
- [x] T027 Reportes y filtros por fecha en UTC → fecha local con `TZ=America/Santiago`
- [x] T028 Login insensible a mayúsculas; `negocios` guarda emails en minúsculas
- [x] T029 Web: mensajes de login (401/429/sin conexión), clave mín. 8 en formularios, bloque WhatsApp solo SUPERADMIN
- [x] T030 Suite E2E: 99/99 OK (login, roles, catálogo, ofertas, caja, ventas, fiado, anulación, cuadratura, lotes, archivos, sesión, fuerza bruta)