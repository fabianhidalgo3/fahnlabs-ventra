/*
 * Datos de DEMO para desarrollo: negocio "FHAN Market" con admin, vendedor, productos,
 * lotes, promociones y ~120 ventas de los últimos 30 días. No corre en producción.
 * Uso: node prisma/seed.js
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

if (process.env.NODE_ENV === 'production') {
  console.error('seed.js crea usuarios demo: no se ejecuta con NODE_ENV=production');
  process.exit(1);
}

function ean13(seq) {
  const base = '200' + String(seq).padStart(9, '0');
  const sum = base.split('').reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return base + ((10 - (sum % 10)) % 10);
}

async function main() {
  if (await prisma.business.findFirst({ where: { name: 'FHAN Market' } })) {
    console.log('El negocio demo ya existe, seed omitido.');
    return;
  }
  const biz = await prisma.business.create({ data: { name: 'FHAN Market' } });
  const businessId = biz.id;

  for (const u of [
    { name: 'Admin Demo', email: 'admin@fhanlabs.cl', role: 'ADMIN', password: 'admin123' },
    { name: 'Vendedor Demo', email: 'vendedor@fhanlabs.cl', role: 'VENDEDOR', password: 'vendedor123' },
  ]) {
    await prisma.user.create({
      data: { businessId, name: u.name, email: u.email, role: u.role, passwordHash: await bcrypt.hash(u.password, 10) },
    });
  }

  const cats = {};
  for (const name of ['Abarrotes', 'Lácteos', 'Bebidas', 'Panadería', 'Aseo']) {
    cats[name] = await prisma.category.create({ data: { businessId, name } });
  }

  const productDefs = [
    ['Arroz Grado 1 1kg', 'Abarrotes', 1890, 1200, 48, 10, 90],
    ['Aceite Vegetal 1L', 'Abarrotes', 3290, 2400, 30, 8, 180],
    ['Leche Entera 1L', 'Lácteos', 1290, 950, 60, 15, 12],
    ['Yogurt Natural 125g', 'Lácteos', 450, 280, 80, 20, 6],
    ['Queso Gauda 250g', 'Lácteos', 3590, 2700, 25, 5, 20],
    ['Bebida Cola 1.5L', 'Bebidas', 2190, 1500, 55, 12, 150],
    ['Agua Mineral 1.5L', 'Bebidas', 990, 600, 70, 15, 365],
    ['Pan de Molde Integral', 'Panadería', 2490, 1700, 22, 6, 5],
    ['Galletas Avena 300g', 'Panadería', 1590, 1000, 35, 8, 60],
    ['Detergente Líquido 3L', 'Aseo', 6990, 5000, 18, 4, 720],
    ['Lavalozas 750ml', 'Aseo', 1790, 1200, 26, 6, 540],
    ['Huevos Docena', 'Abarrotes', 3990, 3000, 40, 10, 18],
  ];

  const products = [];
  for (const [i, [name, cat, price, cost, stock, minStock, shelfDays]] of productDefs.entries()) {
    const seq = i + 1;
    const lot = String(seq).padStart(3, '0');
    products.push(
      await prisma.product.create({
        data: {
          businessId, name, price, cost, stock, minStock,
          sku: 'SKU-' + String(seq).padStart(4, '0'),
          barcode: ean13(seq),
          categoryId: cats[cat].id,
          // Dos lotes: uno próximo a vencer y otro más lejano
          batches: {
            create: [
              { lotCode: `L-${lot}A`, quantity: Math.ceil(stock / 2), expiresAt: new Date(Date.now() + Math.min(shelfDays, 3 + seq) * 86400000) },
              { lotCode: `L-${lot}B`, quantity: Math.floor(stock / 2), expiresAt: new Date(Date.now() + shelfDays * 86400000) },
            ],
          },
        },
      }),
    );
  }

  await prisma.promotion.create({ data: { businessId, name: 'Lácteos -10%', type: 'PORCENTAJE', percent: 10, categoryId: cats['Lácteos'].id } });
  const cola = products.find((p) => p.name === 'Bebida Cola 1.5L');
  await prisma.promotion.create({
    data: { businessId, name: 'Bebida Cola 3×$5.000', type: 'PACK_PRECIO', packQty: 3, packPrice: 5000, products: { create: [{ productId: cola.id }] } },
  });

  // Ventas de los últimos 30 días para alimentar reportes
  const payments = ['EFECTIVO', 'DEBITO', 'CREDITO', 'TRANSFERENCIA'];
  let ventas = 0;
  for (let day = 30; day >= 0; day--) {
    for (let v = 0, n = 2 + Math.floor(Math.random() * 5); v < n; v++) {
      const date = new Date(Date.now() - day * 86400000);
      date.setHours(9 + Math.floor(Math.random() * 11), Math.floor(Math.random() * 60));
      const chosen = [...products].sort(() => 0.5 - Math.random()).slice(0, 1 + Math.floor(Math.random() * 4));
      const lines = chosen.map((p) => {
        const quantity = 1 + Math.floor(Math.random() * 3);
        return { productId: p.id, quantity, unitPrice: p.price, total: Number(p.price) * quantity };
      });
      const total = lines.reduce((s, l) => s + l.total, 0);
      const neto = Math.round(total / 1.19);
      await prisma.sale.create({
        data: {
          businessId, subtotal: neto, tax: total - neto, total, createdAt: date,
          payment: payments[Math.floor(Math.random() * payments.length)],
          items: { create: lines },
          boleta: { create: { createdAt: date } },
        },
      });
      ventas++;
    }
  }

  console.log(`Seed listo: FHAN Market, admin@fhanlabs.cl / vendedor@fhanlabs.cl, ${products.length} productos, 2 ofertas, ${ventas} ventas.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
