# Revisión de seguridad — Ventra

Checklist obligatoria (Principio VI de la constitución). Toda spec que toque dinero, autenticación,
roles, datos de un negocio o archivos la responde en su plan. Antes de publicar: `/security-review`.

## Checklist por funcionalidad

- [ ] **Montos en el servidor:** precios, descuentos, abonos y montos de caja se calculan o validan en la API, con topes; nada de confiar en el total que manda el cliente.
- [ ] **DTO con `class-validator`** para cada `@Body()` (no `type`/`interface`): enteros con `@IsInt`, mínimos y máximos, enums con `@IsEnum`, IDs con `@IsUUID`.
- [ ] **Multi-tenant:** toda consulta filtra por `businessId`, **y todo ID que llega del cliente** (producto, cliente, venta) se verifica que pertenezca al negocio antes de usarlo o enlazarlo.
- [ ] **Roles:** el endpoint declara `@Roles(...)`; un usuario no puede otorgar un rol mayor al suyo.
- [ ] **Concurrencia:** descuentos de stock y abonos usan actualizaciones condicionales (`updateMany` con `where: { stock: { gte } }`) o bloqueo, no "leer y luego escribir".
- [ ] **Archivos:** lo que sube o genera un negocio (boletas, guías, fotos) se sirve solo autenticado y del mismo negocio, con nombres no adivinables.
- [ ] **Secretos:** solo por variables de entorno; la app no arranca en producción sin ellos.
- [ ] **Auditoría:** anulaciones, descuentos manuales y cierres de caja registran quién y cuándo.

## Requisitos de despliegue

- [ ] `JWT_SECRET` aleatorio de 32+ caracteres; la API se niega a arrancar sin él.
- [ ] Límite de peticiones (`@nestjs/throttler`), sobre todo en `/auth/login`.
- [ ] `helmet`, CORS limitado al dominio propio, HTTPS.
- [ ] Contraseñas demo eliminadas o rotadas; usuarios seed desactivados.
- [ ] Respaldos automáticos de PostgreSQL.

## Estado (2026-12-09)

**H1–H17 cerrados** en la rama `001-seguridad-produccion` (ver `specs/001-seguridad-produccion/tasks.md`),
verificados con la suite E2E (99/99). Además: H10 promociones, H11 lotes, H12 foto de producto,
H13 WhatsApp, H14 conteos, H15 precios masivos, H16 tamaño de uploads, H17 categoría ajena.

### Riesgos aceptados / pendientes

| Riesgo | Mitigación actual |
|---|---|
| Boletas y fotos se sirven en `/uploads` sin login | nombre con UUID no adivinable; mover a descarga autenticada |
| WhatsApp es una sola sesión para toda la plataforma | solo SUPERADMIN; desactivar con `WHATSAPP_ENABLED=false` si no se usa |
| DTE/SII simulado | no entregar las boletas como documento tributario válido |
| Abonos de fiado se suman al efectivo esperado (se asume pago en efectivo) | si se abona por transferencia, anotarlo en el cierre |
| N° de venta y folio de boleta son correlativos globales, no por negocio | irrelevante con DTE simulado; resolver al integrar SII (CAF por negocio) |
| Rol cacheado en el navegador (menú) | la API toma el rol desde la base en cada request |

## Hallazgos originales (revisión 2026-12-09, todos cerrados)

| # | Severidad | Hallazgo | Dónde |
|---|---|---|---|
| 1 | Crítica | Un ADMIN puede crear o promover usuarios a `SUPERADMIN` (los DTO aceptan cualquier `Role`). Un SUPERADMIN gestiona todos los negocios y crea usuarios en cualquiera: el admin de un cliente toma control de todo el sistema. | `api/src/auth/users.controller.ts` |
| 2 | Crítica | Si falta `JWT_SECRET`, se firma con `'ventra-dev-secret'` (público en el código): cualquiera fabrica un token SUPERADMIN. | `api/src/auth/auth.module.ts` |
| 3 | Alta | Boletas en `/uploads/boletas/boleta-{folio}.pdf` sin autenticación y con folio correlativo global: se pueden descargar las boletas de todos los negocios. Lo mismo para `/uploads/docs` y `/uploads/products`. | `api/src/main.ts`, `sales/dte.provider.ts` |
| 4 | Alta | Descuento manual sin tope ni rol: un vendedor puede dejar cualquier venta en $0 (la UI ofrece 5 %/10 %, la API acepta cualquier monto). | `api/src/sales/sales.service.ts` |
| 5 | Alta | Sin límite de peticiones en el login: fuerza bruta de contraseñas. Sin `helmet`. | `api/src/main.ts` |
| 6 | Media | Venta al fiado con `customerId` de otro negocio: no se verifica, y la deuda aparece en ese otro negocio. | `api/src/sales/sales.service.ts` |
| 7 | Media | El cuerpo de ventas, caja, fiado y publicaciones no se valida (tipos TS en lugar de DTO). | `sales`, `cash`, `fiado` controllers |
| 8 | Media | Stock y abonos con "leer y luego escribir": dos ventas simultáneas pueden dejar stock negativo; dos abonos, pagar de más. | `sales.service.ts`, `fiado.service.ts` |
| 9 | Baja | Token aceptado por query (`?token=`): queda en logs e historial. Tokens de 12 h sin revocación al desactivar un usuario. | `api/src/auth/auth.guards.ts` |
