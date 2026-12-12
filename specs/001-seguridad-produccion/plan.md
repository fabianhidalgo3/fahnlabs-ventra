# Implementation Plan: Seguridad para producción

**Branch**: `001-seguridad-produccion` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

## Summary

Cerrar los 17 hallazgos de la revisión completa de `api/src` sin cambiar la experiencia de uso:
validar roles y propiedad por negocio en cada acceso por ID, mover las reglas de dinero al
servidor, endurecer arranque, autenticación y archivos.

## Technical Context

**Language/Version**: TypeScript, NestJS 11, Prisma 6, PostgreSQL 16
**New dependencies**: `@nestjs/throttler`, `helmet`
**Testing**: `npm run build` + verificación manual de los escenarios de la spec con la API corriendo
**Constraints**: Prisma 6 anclado; interfaz en español; sin cambios de esquema (no hace falta migración)

## Constitution Check

| Principio | Cumplimiento |
|---|---|
| I. Multi-tenant | Corrige accesos sin `businessId` (promociones, lotes, foto de producto, fiado, IDs enlazados). |
| II. CLP enteros | Precios importados y ajustados se redondean y deben ser > 0. |
| III. Versiones ancladas | No se tocan Prisma ni pdfmake. |
| IV. Español | Todos los mensajes de error nuevos en español. |
| V. Reglas POS | Se mantienen; el tope de descuento del vendedor se agrega como regla nueva configurable. |
| VI. Seguridad | Es el objetivo de esta funcionalidad. |

## Design decisions

1. **JWT**: `JwtModule.registerAsync` con `ConfigService` (antes `process.env` se leía al importar el
   módulo, antes de que `ConfigModule` cargara el `.env`, y podía caer al secreto por defecto).
   Helper `getJwtSecret()` que lanza error si falta o mide menos de 32.
2. **Guard**: tras verificar el token, una consulta por petición a `User` (+ `Business.active`)
   que reemplaza `role` y `businessId` por los de la base. Costo: una consulta indexada por PK.
3. **Throttler**: `ThrottlerModule` global 300/min; `@Throttle` 10/min en `/auth/login`.
   `TRUST_PROXY` (como en TCG) para obtener la IP real detrás de un proxy.
4. **Descuento**: `SalesService.create` recibe el rol; VENDEDOR ≤ `MAX_DESCUENTO_VENDEDOR_PCT` % del bruto.
5. **Stock**: `updateMany({ where: { id, businessId, stock: { gte: qty } } })`; si `count === 0`, stock insuficiente.
6. **Abonos**: transacción `Serializable` que recalcula la deuda dentro de la transacción.
7. **Boletas**: `boleta-{folio}-{uuid}.pdf`; script `prisma/fix-boleta-paths.js` para renombrar las existentes.
8. **Uploads**: `limits: { fileSize: 10 MB }` en cada `FileInterceptor`.

## Files

`main.ts`, `app.module.ts`, `auth/*`, `sales/*`, `cash/*`, `fiado/*`, `promotions/*`, `batches/*`,
`inventory/*`, `products/*`, `purchase-docs/*`, `negocios/*`, `whatsapp/*`, `reports/*`, nuevo
`common/jwt-secret.ts`, nuevo `prisma/fix-boleta-paths.js`.
