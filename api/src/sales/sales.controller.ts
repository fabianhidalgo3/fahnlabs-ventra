import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Payment } from '@prisma/client';
import { SalesService } from './sales.service';
import { Roles, CurrentUser } from '../auth/auth.decorators';
import type { JwtUser } from '../auth/auth.decorators';

export class SaleItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string;

  @Type(() => Number)
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @Min(1, { message: 'La cantidad debe ser al menos 1' })
  @Max(10_000)
  quantity!: number;
}

export class CreateSaleDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'La venta necesita al menos un ítem' })
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items!: SaleItemDto[];

  @IsOptional()
  @IsEnum(Payment, { message: 'Medio de pago inválido' })
  payment?: Payment;

  /** Descuento manual en pesos (las ofertas las calcula el servidor). */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El descuento debe ser un monto entero en pesos' })
  @Min(0)
  discount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  tendered?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  customerId?: string;
}

@Controller('sales')
export class SalesController {
  constructor(private readonly service: SalesService) {}

  @Post()
  create(@CurrentUser() user: JwtUser, @Body() body: CreateSaleDto) {
    return this.service.create(user.businessId, body, user.role);
  }

  @Get()
  list(@CurrentUser() user: JwtUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.service.list(user.businessId, { from, to });
  }

  @Get(':id')
  get(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.service.get(user.businessId, id);
  }

  @Roles('ADMIN')
  @Post(':id/void')
  void(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.service.void(user.businessId, id);
  }
}
