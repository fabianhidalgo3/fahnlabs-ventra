# Ventra — Hoja de contexto

Sistema de ventas multinegocio (POS para minimarkets) de **FHAN Labs**.
Fecha de este snapshot: 2026-12-09 (rama `001-seguridad-produccion`: endurecimiento de seguridad + E2E 99/99).

## Stack

| Capa | Tecnología | Puerto |
|---|---|---|
| API | NestJS 11 + Prisma 6 + PostgreSQL 16 | **3010** |
| Web admin/POS | Angular 21 standalone + Tailwind 4 (base TailAdmin) + AG Grid 36 + ApexCharts | **4310** |
| Móvil | Ionic (totales del día + inventario con escáner) | 8101 |
| Base de datos | Postgres 16 en Docker (`admin` / `adminpass`, db `ventra`) | **5433** |
| IA asistente | Ollama local `llama3.1:8b` | 11434 |
| WhatsApp | whatsapp-web.js + LocalAuth (sesión en `api/.wwebjs_auth`, excluida del zip) | — |

Versiones ancladas (no subir sin revisar): `prisma@6` / `@prisma/client@6` (la 7 rompe config), `pdfmake@0.2` (la 0.3 elimina PdfPrinter).

## Estructura

```
ventra/
├── api/        NestJS: auth, products, sales, cash, fiado, promotions,
│               purchase-docs, inventory, reports, negocios, assistant,
│               whatsapp, batches. Prisma en api/prisma (schema + seeds).
├── web/        Angular: src/app/core (api/auth/theme/viewport/confirm/grid/charts),
│               shared/layout (sidebar colapsable + top-nav móvil),
│               pages/ventra (pos, productos, producto-detalle, ventas, caja,
│               fiado, ofertas, documentos, usuarios, negocios, reportes,
│               asistente, login). PWA: public/manifest.webmanifest + icons.
└── mobile/     App Ionic.
```

## Cómo levantar

```bash
# 1. Postgres (Docker)
docker start <contenedor-postgres-5433>   # o docker run postgres:16 en :5433

# 2. API
cd api && npm install && npx prisma migrate deploy && node prisma/seed.js
npm run start:dev          # :3010

# 3. Web (proxy /api y /uploads → :3010)
cd web && npm install
npx ng serve --port 4310 --proxy-config proxy.conf.json --host 0.0.0.0
```

### Producción (variables de entorno de la API)

| Variable | Valor |
|---|---|
| `JWT_SECRET` | aleatorio, 32+ caracteres (`openssl rand -hex 32`); sin él la API no arranca |
| `TZ` | `America/Santiago` (reportes y filtros por día usan fecha local) |
| `CORS_ORIGIN` | dominio(s) del panel, separados por coma |
| `TRUST_PROXY` | `1` si va detrás de nginx/Cloudflare (límite de peticiones por IP real) |
| `MAX_DESCUENTO_VENDEDOR_PCT` | tope de descuento manual del vendedor (por defecto 10) |
| `UPLOADS_DIR` | carpeta persistente de boletas, fotos y guías (respaldar) |
| `WHATSAPP_ENABLED` | `false` si no se usa el bot (sesión única, solo SUPERADMIN) |

Primer despliegue: `npx prisma migrate deploy`, luego
`ADMIN_EMAIL=… ADMIN_PASSWORD=… BUSINESS_NAME=… node prisma/create-admin.js`, y si hay
boletas antiguas `node prisma/fix-boleta-paths.js` (las renombra con UUID). Los negocios
y sus usuarios se crean desde `/negocios` (SUPERADMIN). Contraseñas: mínimo 8.

El puerto 5433 hoy lo usa `fahnlabs-ev-chargers-db`.

**Servidor (`tcgserver`, `/opt/ventra`)**: `bash scripts/deploy.sh` despliega `origin/main`.
`.env` del servidor incluye `TRUST_PROXY=2` (Caddy + nginx) y `CORS_ORIGIN`. El panel
comparte la red `emob_default` con otros proyectos: por eso nginx apunta a `ventra-api`
(en esa red `api` es la API de ev-chargers). Respaldo diario 03:30 (`/usr/local/bin/ventra-backup`,
cron `/etc/cron.d/ventra-backup`) a `/opt/backups/ventra`, 14 días: base + uploads.
Restaurar: `gunzip -c db-….sql.gz | docker exec -i ventra-db-1 psql -U ventra -d ventra`.

`seed.js` (solo desarrollo; se niega con `NODE_ENV=production`) crea el negocio demo
"FHAN Market" con admin, vendedor, productos, lotes, 2 ofertas y ventas. Opcionales
sobre ese negocio: `seed-products-masivo.js` (500 productos), `seed-imagenes-reales.js`
(fotos reales desde Open Food Facts, lento: 6,5 s por request).

## Usuarios demo

| Email | Pass | Rol | Negocio |
|---|---|---|---|
| admin@fhanlabs.cl | admin123 | ADMIN | FHAN Market |
| vendedor@fhanlabs.cl | vendedor123 | VENDEDOR | FHAN Market |

Hay además un SUPERADMIN y un segundo negocio de prueba (Almacén Las Rosas / María)
para validar el aislamiento multi-tenant. **Cambiar estas contraseñas antes de
exponer la app públicamente.**

## Modelo / reglas de negocio clave

- **Multi-tenant**: `businessId` en casi todas las tablas; uniques compuestos
  (`[businessId, sku]`, `[businessId, barcode]`, `[businessId, name]`). Todo método
  de servicio recibe `biz` como primer parámetro desde `user.businessId`.
  SUPERADMIN salta el RolesGuard y gestiona negocios en `/negocios`.
- **POS**: no vende con caja cerrada (abre turno rápido desde el banner).
  Descuentos 5 %/10 % + promociones (PORCENTAJE / PACK_PRECIO / NXM), fiado
  (requiere cliente), boleta 80 mm en PDF (pdfmake) con DTE simulado (SII pendiente
  de proveedor real vía `dte.provider.ts`).
- **Fiado**: clientes con deuda, abonos capados a la deuda, recordatorio por
  WhatsApp (link wa.me). Nombres de cliente únicos por negocio.
- **CLP**: directiva `clpMoneda` — puntos de miles en vivo, se guarda entero.
- **Guías/facturas**: foto → webp 1600px (sharp), grilla paginada con modal de
  detalle editable y descarga.

## Quirks conocidos

- Matar la API: `kill -9 $(lsof -t -iTCP:3010)` (WhatsApp cuelga el SIGTERM).
- WhatsApp "browser already running": el servicio se auto-repara
  (`limpiarSesionBloqueada()`); manual: `pkill -f "wwebjs_auth/[s]ession"` + borrar `Singleton*`.
- `ng serve` queda obsoleto tras editar archivos por scripts externos → reiniciar.
- Chrome: `overflow-hidden` en `<button>` colapsa la altura automática.
- Postgres: un valor nuevo de enum no se puede usar en la misma transacción de migración.
- Prisma Decimal serializa como string: usar `Number()` antes de comparar.
- Publicación externa: `cloudflared tunnel --url http://localhost:4310`
  (URL rota en cada reinicio; `allowedHosts: ['.trycloudflare.com']` ya configurado).

## Pendientes

- Integración real de boletas electrónicas SII (hay proveedor simulado).
- Repo git local sin remoto (ofrecido push a GitHub privado, sin confirmar).
- Categorías duplicadas "Aseo" vs "Aseo y Hogar" (merge pendiente).
- Contraseñas demo sin rotar.
- Servir boletas/fotos con autenticación (hoy: nombre UUID no adivinable).
- N° de venta y folio de boleta son globales; al integrar SII, folios (CAF) por negocio.
