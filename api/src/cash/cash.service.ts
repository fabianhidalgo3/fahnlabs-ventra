import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** CLP: número finito entre 0 y $1.000 millones. */
const montoValido = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1e9;

@Injectable()
export class CashService {
  constructor(private prisma: PrismaService) {}

  private openSession(biz: string) {
    return this.prisma.cashSession.findFirst({ where: { status: 'ABIERTA', businessId: biz } });
  }

  async open(biz: string, openingCash: number) {
    if (!montoValido(openingCash)) throw new BadRequestException('Monto de apertura inválido');
    const existing = await this.openSession(biz);
    if (existing)
      throw new BadRequestException(
        'Ya hay una caja abierta. Ciérrala antes de abrir otra.',
      );
    return this.prisma.cashSession.create({
      data: { businessId: biz, openingCash: Math.round(openingCash) },
    });
  }

  /** Resumen de la caja abierta: ventas por medio de pago desde la apertura. */
  async current(biz: string) {
    const session = await this.openSession(biz);
    if (!session) return { session: null };

    const sales = await this.prisma.sale.findMany({
      where: { businessId: biz, createdAt: { gte: session.openedAt }, voidedAt: null },
      select: { payment: true, total: true },
    });
    const byPayment: Record<string, { ventas: number; total: number }> = {};
    for (const s of sales) {
      byPayment[s.payment] ??= { ventas: 0, total: 0 };
      byPayment[s.payment].ventas++;
      byPayment[s.payment].total += Number(s.total);
    }
    const totalVentas = sales.reduce((a, s) => a + Number(s.total), 0);
    const efectivo = byPayment['EFECTIVO']?.total ?? 0;
    // Los abonos de fiado se reciben en el cajón (efectivo)
    const abonos = await this.prisma.creditPayment.aggregate({
      where: { customer: { businessId: biz }, createdAt: { gte: session.openedAt } },
      _sum: { amount: true },
    });
    const abonosFiado = Number(abonos._sum.amount ?? 0);
    return {
      session,
      byPayment,
      totalVentas,
      ventas: sales.length,
      abonosFiado,
      // Lo que debería haber en el cajón: fondo inicial + ventas en efectivo + abonos de fiado
      expectedCash: Number(session.openingCash) + efectivo + abonosFiado,
    };
  }

  async close(biz: string, countedCash: number, note?: string) {
    if (!montoValido(countedCash)) throw new BadRequestException('Monto contado inválido');
    const summary = await this.current(biz);
    if (!summary.session) throw new BadRequestException('No hay caja abierta');
    const expected = summary.expectedCash ?? 0;
    const counted = Math.round(countedCash);
    return this.prisma.cashSession.update({
      where: { id: summary.session.id },
      data: {
        status: 'CERRADA',
        closedAt: new Date(),
        countedCash: counted,
        expectedCash: expected,
        difference: counted - expected,
        note: note?.trim().slice(0, 500) || null,
      },
    });
  }

  history(biz: string) {
    return this.prisma.cashSession.findMany({
      where: { businessId: biz },
      orderBy: { openedAt: 'desc' },
      take: 30,
    });
  }
}
