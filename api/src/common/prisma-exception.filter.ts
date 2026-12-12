import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

/**
 * Traduce errores conocidos de Prisma a respuestas HTTP claras en vez de 500:
 * P2002 (valor único repetido) → 409, P2025 (no existe) → 404,
 * P2003 (referencia inválida) → 400, P2034 (conflicto de transacción) → 409.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const map: Record<string, [number, string]> = {
      P2002: [HttpStatus.CONFLICT, 'Ya existe un registro con ese valor (por ejemplo, el mismo código o SKU)'],
      P2025: [HttpStatus.NOT_FOUND, 'Registro no encontrado'],
      P2003: [HttpStatus.BAD_REQUEST, 'Referencia inválida a otro registro'],
      P2034: [HttpStatus.CONFLICT, 'Otra operación modificó estos datos al mismo tiempo; intenta de nuevo'],
    };
    const [status, message] = map[e.code] ?? [HttpStatus.INTERNAL_SERVER_ERROR, 'Error interno'];
    host.switchToHttp().getResponse<Response>().status(status).json({ statusCode: status, message });
  }
}
