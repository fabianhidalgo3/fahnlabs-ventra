import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type ExpiryLevel = 'vencido' | 'critico' | 'alerta' | 'proximo' | 'ok';

export function expiryLevel(days: number): ExpiryLevel {
  if (days < 0) return 'vencido';
  if (days <= 7) return 'critico';
  if (days <= 15) return 'alerta';
  if (days <= 30) return 'proximo';
  return 'ok';
}

@Injectable()
export class BatchesService {
  constructor(private prisma: PrismaService) {}

  private async assertProduct(biz: string, productId: string) {
    const p = await this.prisma.product.findFirst({ where: { id: productId, businessId: biz }, select: { id: true } });
    if (!p) throw new NotFoundException('Producto no encontrado');
  }

  async create(
    biz: string,
    data: { productId: string; lotCode: string; quantity: number; expiresAt: string },
  ) {
    await this.assertProduct(biz, data.productId);
    return this.prisma.productBatch.create({
      data: {
        productId: data.productId,
        lotCode: data.lotCode.trim(),
        quantity: data.quantity,
        expiresAt: new Date(data.expiresAt),
      },
    });
  }

  async listByProduct(biz: string, productId: string) {
    await this.assertProduct(biz, productId);
    return this.prisma.productBatch.findMany({
      where: { productId },
      orderBy: { expiresAt: 'asc' },
    });
  }

  async alerts(biz: string, days = 30) {
    const limit = new Date(Date.now() + days * 86400000);
    const batches = await this.prisma.productBatch.findMany({
      where: { expiresAt: { lte: limit }, quantity: { gt: 0 }, product: { businessId: biz } },
      include: { product: { select: { id: true, name: true, sku: true, barcode: true } } },
      orderBy: { expiresAt: 'asc' },
    });
    const now = Date.now();
    return batches.map((b) => {
      const d = Math.ceil((b.expiresAt.getTime() - now) / 86400000);
      return { ...b, daysToExpiry: d, level: expiryLevel(d) };
    });
  }

  async remove(biz: string, id: string) {
    const batch = await this.prisma.productBatch.findFirst({
      where: { id, product: { businessId: biz } },
      select: { id: true },
    });
    if (!batch) throw new NotFoundException('Lote no encontrado');
    return this.prisma.productBatch.delete({ where: { id } });
  }
}
