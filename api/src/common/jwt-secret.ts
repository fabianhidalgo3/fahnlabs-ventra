import { ConfigService } from '@nestjs/config';

/**
 * Secreto para firmar los JWT. Es obligatorio y debe tener al menos 32
 * caracteres: con un secreto conocido o corto, cualquiera podría fabricar un
 * token de SUPERADMIN. La API se niega a arrancar si no se cumple.
 * Generar uno con: openssl rand -hex 32
 */
export function getJwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET')?.trim() ?? '';
  if (secret.length < 32 || secret === 'ventra-dev-secret') {
    throw new Error(
      'JWT_SECRET falta o es inseguro: define en api/.env un valor aleatorio de 32+ caracteres (openssl rand -hex 32).',
    );
  }
  return secret;
}
