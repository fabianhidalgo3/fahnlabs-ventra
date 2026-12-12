import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsISO8601, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min } from 'class-validator';
import { BatchesService } from './batches.service';
import { Roles, CurrentUser } from '../auth/auth.decorators';
import type { JwtUser } from '../auth/auth.decorators';

export class CreateBatchDto {
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @IsString()
  @IsNotEmpty({ message: 'El código de lote es obligatorio' })
  @MaxLength(60)
  lotCode!: string;

  @Type(() => Number)
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @Min(1)
  @Max(1_000_000)
  quantity!: number;

  @IsISO8601({}, { message: 'Fecha de vencimiento inválida' })
  expiresAt!: string;
}

@Controller('batches')
export class BatchesController {
  constructor(private readonly service: BatchesService) {}

  @Get('alerts')
  alerts(@CurrentUser() user: JwtUser, @Query('days') days?: string) {
    const d = Math.min(Math.max(Number(days) || 30, 1), 365);
    return this.service.alerts(user.businessId, d);
  }

  @Get('product/:productId')
  byProduct(@CurrentUser() user: JwtUser, @Param('productId') productId: string) {
    return this.service.listByProduct(user.businessId, productId);
  }

  @Roles('ADMIN')
  @Post()
  create(@CurrentUser() user: JwtUser, @Body() body: CreateBatchDto) {
    return this.service.create(user.businessId, body);
  }

  @Roles('ADMIN')
  @Delete(':id')
  remove(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.service.remove(user.businessId, id);
  }
}
