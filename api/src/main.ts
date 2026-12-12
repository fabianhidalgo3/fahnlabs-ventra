import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');

  // Detrás de un proxy (nginx / cloudflared) la IP real viene en
  // X-Forwarded-For. Solo se confía en ella si TRUST_PROXY lo indica (1 = un
  // proxy, 2 = túnel + proxy); sin proxy, confiar permitiría falsificar la IP
  // y saltarse el límite de peticiones.
  const trustProxy = parseInt(process.env.TRUST_PROXY ?? '0', 10);
  if (trustProxy > 0) app.set('trust proxy', trustProxy);

  // Cabeceras de seguridad. crossOriginResourcePolicy se relaja para que la
  // web (otro origen en desarrollo) pueda mostrar imágenes y PDF de /uploads.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // CORS: en producción, CORS_ORIGIN con el dominio propio (lista separada por
  // comas). Sin definir se mantiene abierto para desarrollo.
  const corsOrigin = (process.env.CORS_ORIGIN ?? '').trim();
  app.enableCors(
    corsOrigin
      ? { origin: corsOrigin.split(',').map((o) => o.trim()).filter(Boolean) }
      : undefined,
  );

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  app.useGlobalFilters(new PrismaExceptionFilter());
  // Misma carpeta donde se guardan los archivos (UPLOADS_DIR).
  app.useStaticAssets(process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads'), {
    prefix: '/uploads',
    index: false,
    dotfiles: 'deny',
  });
  await app.listen(process.env.PORT ?? 3001);
  console.log(`Ventra API en http://localhost:${process.env.PORT ?? 3001}/api`);
}
void bootstrap();
