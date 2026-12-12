import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { ProductsModule } from './products/products.module';
import { BatchesModule } from './batches/batches.module';
import { SalesModule } from './sales/sales.module';
import { ReportsModule } from './reports/reports.module';
import { InventoryModule } from './inventory/inventory.module';
import { PurchaseDocsModule } from './purchase-docs/purchase-docs.module';
import { AssistantModule } from './assistant/assistant.module';
import { CashModule } from './cash/cash.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { FiadoModule } from './fiado/fiado.module';
import { NegociosModule } from './negocios/negocios.module';
import { PromotionsModule } from './promotions/promotions.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Límite de peticiones por IP: 300/min general (un POS escaneando rápido
    // queda muy por debajo); el login tiene su propio límite más estricto.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    PrismaModule,
    AuthModule,
    ProductsModule,
    BatchesModule,
    SalesModule,
    ReportsModule,
    InventoryModule,
    PurchaseDocsModule,
    AssistantModule,
    CashModule,
    WhatsappModule,
    FiadoModule,
    NegociosModule,
    PromotionsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
