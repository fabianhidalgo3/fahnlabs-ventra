// Renombra las boletas antiguas (boleta-{folio}.pdf, adivinables) a
// boleta-{folio}-{uuid}.pdf y actualiza pdfPath. Idempotente.
// Uso (una vez, en api/): node prisma/fix-boleta-paths.js
const { PrismaClient } = require('@prisma/client');
const { existsSync, renameSync } = require('fs');
const { join } = require('path');
const { randomUUID } = require('crypto');

const prisma = new PrismaClient();
const dir = join(process.env.UPLOADS_DIR ?? './uploads', 'boletas');

(async () => {
  const boletas = await prisma.boleta.findMany({
    where: { pdfPath: { endsWith: '.pdf' } },
    select: { id: true, folio: true, pdfPath: true },
  });
  let renamed = 0;
  for (const b of boletas) {
    if (b.pdfPath !== `/uploads/boletas/boleta-${b.folio}.pdf`) continue; // ya migrada
    const file = `boleta-${b.folio}-${randomUUID()}.pdf`;
    const from = join(dir, `boleta-${b.folio}.pdf`);
    if (existsSync(from)) renameSync(from, join(dir, file));
    await prisma.boleta.update({ where: { id: b.id }, data: { pdfPath: `/uploads/boletas/${file}` } });
    renamed++;
  }
  console.log(`Boletas renombradas: ${renamed} de ${boletas.length}`);
  await prisma.$disconnect();
})();
