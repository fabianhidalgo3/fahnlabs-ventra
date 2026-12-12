import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Roles, CurrentUser } from './auth.decorators';
import type { JwtUser } from './auth.decorators';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength, IsBoolean } from 'class-validator';
import { Transform } from 'class-transformer';
import * as bcrypt from 'bcryptjs';

/**
 * Roles que un ADMIN puede asignar. SUPERADMIN queda fuera a propósito: un
 * SUPERADMIN gestiona TODOS los negocios, y solo se crea por consola.
 */
const ROLES_ASIGNABLES = ['ADMIN', 'VENDEDOR'] as const;
type RolAsignable = (typeof ROLES_ASIGNABLES)[number];

class CreateUserDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(80)
  name!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Ingresa un email válido' })
  @MaxLength(120)
  email!: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(72)
  password!: string;

  @IsIn(ROLES_ASIGNABLES, { message: 'Rol inválido: usa ADMIN o VENDEDOR' })
  role!: RolAsignable;
}

class UpdateUserDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(72)
  password?: string;

  @IsOptional()
  @IsIn(ROLES_ASIGNABLES, { message: 'Rol inválido: usa ADMIN o VENDEDOR' })
  role?: RolAsignable;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

const SAFE = { id: true, name: true, email: true, role: true, active: true, createdAt: true };

@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private prisma: PrismaService) {}

  @Get()
  list(@CurrentUser() user: JwtUser) {
    return this.prisma.user.findMany({ where: { businessId: user.businessId }, select: SAFE, orderBy: { createdAt: 'asc' } });
  }

  @Post()
  async create(@CurrentUser() user: JwtUser, @Body() dto: CreateUserDto) {
    const exists = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (exists) throw new BadRequestException('Ese email ya está registrado');
    return this.prisma.user.create({
      data: {
        businessId: user.businessId,
        name: dto.name,
        email: dto.email,
        role: dto.role,
        passwordHash: await bcrypt.hash(dto.password, 10),
      },
      select: SAFE,
    });
  }

  @Patch(':id')
  async update(@CurrentUser() user: JwtUser, @Param('id') id: string, @Body() dto: UpdateUserDto) {
    const target = await this.prisma.user.findFirst({ where: { id, businessId: user.businessId } });
    if (!target) throw new BadRequestException('Usuario no encontrado en tu negocio');
    // Un SUPERADMIN no se edita desde el panel de un negocio.
    if (target.role === 'SUPERADMIN') throw new BadRequestException('Este usuario no se puede editar aquí');
    // Evita que un admin se quite su propio acceso por error.
    if (target.id === user.sub && (dto.active === false || (dto.role && dto.role !== target.role)))
      throw new BadRequestException('No puedes desactivarte ni cambiar tu propio rol');
    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.password) data.passwordHash = await bcrypt.hash(dto.password, 10);
    return this.prisma.user.update({ where: { id }, data, select: SAFE });
  }

  @Delete(':id')
  async remove(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    const target = await this.prisma.user.findFirst({ where: { id, businessId: user.businessId } });
    if (!target) throw new BadRequestException('Usuario no encontrado en tu negocio');
    if (target.role === 'SUPERADMIN') throw new BadRequestException('Este usuario no se puede editar aquí');
    if (target.id === user.sub) throw new BadRequestException('No puedes desactivarte a ti mismo');
    return this.prisma.user.update({
      where: { id },
      data: { active: false },
      select: SAFE,
    });
  }
}
