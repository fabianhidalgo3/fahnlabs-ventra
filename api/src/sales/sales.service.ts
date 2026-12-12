import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DteProvider } from './dte.provider';
import { PromotionsService } from '../promotions/promotions.service';
import { Payment, Role } from '@prisma/client';

/**
 * Tope del descuento manual que puede dar un VENDEDOR, en % del bruto
 * (MAX_DESCUENTO_VENDEDOR_PCT, 10 por defecto, igual al botón mayor del POS).
 * Un ADMIN puede descontar hasta el total. Evita ventas a $0 por la caja.
 */
const maxDescuentoVendedorPct = () => {
  const v = Number(process.env.MAX_DESCUENTO_VENDEDOR_PCT ?? 10);
  return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 10;
};

/** Forma de la venta; se valida en CreateSaleDto (sales.controller.ts). */
export type CreateSaleInput = {
  items: { productId?: string; barcode?: string; quantity: number }[];
  payment?: Payment;
  discount?: number;
  tendered?: number;
  customerId?: string;
};

@Injectable()
export class SalesService {
  constructor(
    private prisma: PrismaService,
    private dte: DteProvider,
    private promotions: PromotionsService,
  ) {}

  async create(biz: string, input: CreateSaleInput, role: Role = 'VENDEDOR') {
    if (!input.items?.length)
      throw new BadRequestException('La venta necesita al menos un ítem');
    if (input.payment === 'FIADO' && !input.customerId)
      throw new BadRequestException('Una venta al fiado necesita un cliente');
    // El cliente del fiado debe ser de ESTE negocio y estar activo.
    if (input.payment === 'FIADO') {
      const customer = await this.prisma.customer.findFirst({
        where: { id: input.customerId, businessId: biz, active: true },
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('Cliente de fiado no encontrado');
    }

    // Regla de caja: no se puede vender sin un turno abierto
    const cajaAbierta = await this.prisma.cashSession.findFirst({
      where: { businessId: biz, status: 'ABIERTA' },
    });
    if (!cajaAbierta)
      throw new BadRequestException('La caja está cerrada: abre un turno antes de vender');

    const sale = await this.prisma.$transaction(async (tx) => {
      const lines: {
        productId: string;
        categoryId: string | null;
        name: string;
        quantity: number;
        unitPrice: number;
        total: number;
      }[] = [];

      for (const item of input.items) {
        if (item.quantity <= 0)
          throw new BadRequestException('Cantidad inválida');
        const product = item.productId
          ? await tx.product.findFirst({ where: { id: item.productId, businessId: biz } })
          : await tx.product.findFirst({
              where: { businessId: biz, OR: [{ barcode: item.barcode }, { sku: item.barcode }] },
            });
        if (!product)
          throw new NotFoundException(
            `Producto no encontrado: ${item.productId ?? item.barcode}`,
          );
        if (!product.active)
          throw new BadRequestException(`"${product.name}" está desactivado y no se puede vender`);

        // Descuento condicional: solo baja si TODAVÍA hay stock suficiente.
        // Evita que dos ventas simultáneas del último producto dejen stock
        // negativo (leer y luego escribir no es atómico).
        const dec = await tx.product.updateMany({
          where: { id: product.id, businessId: biz, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (dec.count === 0) {
          const fresh = await tx.product.findUnique({ where: { id: product.id }, select: { stock: true } });
          throw new BadRequestException(
            `Stock insuficiente de "${product.name}" (quedan ${fresh?.stock ?? 0})`,
          );
        }

        const unitPrice = Number(product.price);
        lines.push({
          productId: product.id,
          categoryId: product.categoryId,
          name: product.name,
          quantity: item.quantity,
          unitPrice,
          total: unitPrice * item.quantity,
        });
      }

      // Precios con IVA incluido (práctica chilena): neto = total / 1.19
      const bruto = lines.reduce((s, l) => s + l.total, 0);
      // Descuento automático por ofertas/promociones vigentes (la mejor por línea)
      const promo = await this.promotions.computeDiscounts(biz, 
        lines.map((l) => ({
          productId: l.productId,
          categoryId: l.categoryId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
      );
      // Sale.discount guarda la suma: descuento manual + descuento por ofertas,
      // con el clamp existente al bruto.
      const manualDiscount = Math.max(Math.round(input.discount ?? 0), 0);
      if (role === 'VENDEDOR') {
        const pct = maxDescuentoVendedorPct();
        // El tope se calcula sobre lo que queda tras las ofertas automáticas.
        const tope = Math.floor(((bruto - promo.totalDiscount) * pct) / 100);
        if (manualDiscount > tope)
          throw new BadRequestException(
            `El descuento manual máximo para un vendedor es ${pct} % ($${tope.toLocaleString('es-CL')}). Pide a un administrador que lo autorice.`,
          );
      }
      const discount = Math.min(manualDiscount + promo.totalDiscount, bruto);
      const total = bruto - discount;
      const neto = Math.round(total / 1.19);
      const iva = total - neto;

      const tendered =
        input.tendered != null && input.tendered >= total
          ? Math.round(input.tendered)
          : null;
      const change = tendered != null ? tendered - total : null;

      const created = await tx.sale.create({
        data: {
          businessId: biz,
          subtotal: neto,
          tax: iva,
          discount,
          total,
          tendered,
          change,
          payment: input.payment ?? 'EFECTIVO',
          customerId: input.payment === 'FIADO' ? input.customerId : undefined,
          items: {
            create: lines.map((l) => ({
              productId: l.productId,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              total: l.total,
            })),
          },
          boleta: { create: {} },
        },
        include: { items: { include: { product: true } }, boleta: true },
      });
      return { created, lines, neto, iva, discount, total, tendered, change };
    });

    // PDF fuera de la transacción (I/O lento no debe bloquear la BD)
    const { pdfPath, provider } = await this.dte.emitirBoleta({
      folio: sale.created.boleta!.folio,
      saleNumber: sale.created.number,
      createdAt: sale.created.createdAt,
      items: sale.lines,
      neto: sale.neto,
      iva: sale.iva,
      discount: sale.discount,
      total: sale.total,
      payment: sale.created.payment,
      tendered: sale.tendered ?? undefined,
      change: sale.change ?? undefined,
    });
    const boleta = await this.prisma.boleta.update({
      where: { id: sale.created.boleta!.id },
      data: { pdfPath, provider },
    });

    return { ...sale.created, boleta };
  }

  list(biz: string, params: { from?: string; to?: string }) {
    return this.prisma.sale.findMany({
      where: {
        businessId: biz,
        createdAt: {
          gte: params.from ? new Date(params.from + 'T00:00:00') : undefined,
          lte: params.to ? new Date(params.to + 'T23:59:59') : undefined,
        },
      },
      include: { items: { include: { product: true } }, boleta: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async get(biz: string, id: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id, businessId: biz },
      include: { items: { include: { product: true } }, boleta: true },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada');
    return sale;
  }

  /** Anula la venta: devuelve el stock y marca la boleta como ANULADA. */
  async void(biz: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findFirst({
        where: { id, businessId: biz },
        include: { items: true, boleta: true },
      });
      if (!sale) throw new NotFoundException('Venta no encontrada');
      if (sale.voidedAt) throw new BadRequestException('La venta ya está anulada');

      for (const item of sale.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
      if (sale.boleta) {
        await tx.boleta.update({
          where: { id: sale.boleta.id },
          data: { status: 'ANULADA' },
        });
      }
      return tx.sale.update({
        where: { id },
        data: { voidedAt: new Date() },
        include: { items: { include: { product: true } }, boleta: true },
      });
    });
  }
}
