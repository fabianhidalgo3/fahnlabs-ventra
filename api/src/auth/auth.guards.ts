import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY, ROLES_KEY, JwtUser } from './auth.decorators';
import type { Role } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';

/** Rutas que se abren como link directo (<img src>) y aceptan ?token=. */
const QUERY_TOKEN_PATHS = /\/(barcode|qr)\.png$/;

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private jwt: JwtService,
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: JwtUser }>();
    const header = req.headers.authorization ?? '';
    // El token por query solo vale para las imágenes de códigos (se abren como
    // <img src>); en el resto quedaría en logs e historial del navegador.
    const token = header.startsWith('Bearer ')
      ? header.slice(7)
      : QUERY_TOKEN_PATHS.test(req.path)
        ? (req.query['token'] as string | undefined)
        : undefined;
    if (!token) throw new UnauthorizedException('Token requerido');

    let payload: JwtUser;
    try {
      payload = await this.jwt.verifyAsync<JwtUser>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o expirado');
    }

    // El token dura 12 h: se confirma en la base que el usuario y su negocio
    // siguen activos, y el rol/negocio se toman de la base (un cambio de rol o
    // una desactivación rigen desde la siguiente petición).
    const dbUser = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { active: true, role: true, businessId: true, business: { select: { active: true } } },
    });
    if (!dbUser || !dbUser.active || !dbUser.business.active)
      throw new UnauthorizedException('Sesión no válida: el usuario o el negocio están desactivados');

    req.user = { ...payload, role: dbUser.role, businessId: dbUser.businessId };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles?.length) return true;
    const { user } = ctx.switchToHttp().getRequest<{ user?: JwtUser }>();
    if (!user) return false;
    if (user.role === 'SUPERADMIN') return true;
    if (!roles.includes(user.role))
      throw new ForbiddenException('Requiere perfil ' + roles.join(' o '));
    return true;
  }
}
