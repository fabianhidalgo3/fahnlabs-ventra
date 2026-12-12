# Constitución de Ventra

Sistema de ventas multinegocio (POS para minimarkets) de FHAN Labs. Las reglas de este documento
mandan sobre cualquier spec, plan o tarea. El contexto operativo (puertos, usuarios demo, quirks)
vive en `CONTEXTO.md` y `CLAUDE.md`.

## Principios

### I. Aislamiento multi-tenant (NO NEGOCIABLE)

Todo método de servicio recibe `biz` (de `user.businessId`) como primer parámetro y filtra por
`businessId`. Toda tabla nueva con datos de un negocio lleva `businessId` y sus uniques son
compuestos (`[businessId, …]`). Solo el rol SUPERADMIN puede operar fuera de su negocio. Una spec
que toque datos debe decir cómo se mantiene el aislamiento, y el plan debe incluir una prueba con
dos negocios.

### II. Dinero en CLP, enteros, IVA incluido

Los precios incluyen IVA 19 % y todos los montos son pesos chilenos enteros. Nunca se guardan
decimales de moneda. Los `Decimal` de Prisma se convierten con `Number()` antes de comparar.

### III. Versiones ancladas

`prisma@6` / `@prisma/client@6` y `pdfmake@0.2` no se suben sin un plan propio que lo justifique
y lo pruebe (la 7 de Prisma rompe la configuración; la 0.3 de pdfmake elimina `PdfPrinter`).

### IV. Interfaz en español

Toda pantalla, mensaje y documento para el usuario final está en español de Chile.

### V. Reglas de negocio del POS

No se vende con caja cerrada. El fiado exige cliente y los abonos no superan la deuda. Los nombres
de cliente son únicos por negocio. La emisión de boletas pasa siempre por `dte.provider.ts`.

### VI. Seguridad antes de producción (NO NEGOCIABLE)

Ningún cambio llega a producción sin pasar la revisión de seguridad de `.specify/memory/seguridad.md`.
En particular:
- **Montos:** todo monto (precio, descuento, abono, caja) se calcula o valida en el servidor; el
  cliente nunca decide cuánto se cobra.
- **Validación de entradas:** todo cuerpo de petición se valida con una clase DTO de
  `class-validator`; un `type` o `interface` no valida nada.
- **Permisos:** un rol solo puede otorgar roles iguales o menores al suyo.
- **Archivos:** boletas, documentos e imágenes de un negocio no se sirven sin autenticación.
- **Pendientes:** mientras la sección "Hallazgos abiertos" de `seguridad.md` tenga ítems críticos
  o altos, el sistema no se publica.

## Stack y restricciones

API NestJS 11 + Prisma 6 + PostgreSQL 16 (:3010); web Angular 21 standalone + Tailwind 4 (:4310);
app móvil Ionic (:8101); asistente con Ollama local. Un cambio de stack o de puerto se documenta en
`CONTEXTO.md`. Las contraseñas demo no se usan en un entorno expuesto públicamente.

## Flujo de trabajo

1. Toda funcionalidad nueva parte con `/speckit-specify` y pasa por plan y tareas antes de
   implementarse.
2. Las migraciones de Prisma se prueban con `prisma migrate deploy` sobre una base con datos; un
   valor nuevo de enum no se usa en la misma migración que lo crea.
3. Al terminar un cambio relevante se actualiza `CONTEXTO.md` (fecha, qué cambió, pendientes).
4. **Revisión de seguridad:** toda spec que toque dinero, autenticación, roles, datos de un negocio
   o archivos incluye una sección "Seguridad", y su plan responde la checklist de `seguridad.md`.
   Antes de publicar se ejecuta `/security-review` sobre los cambios y se corrige todo hallazgo
   crítico o alto.

## Gobernanza

Esta constitución manda sobre las demás prácticas. Cambiarla requiere actualizar la versión
(semántica: MAJOR quita o redefine un principio, MINOR agrega uno, PATCH aclara) y la fecha de
enmienda. Todo plan verifica cumplimiento en su sección "Constitution Check".

**Version**: 1.1.0 | **Ratified**: 2026-12-09 | **Last Amended**: 2026-12-09
