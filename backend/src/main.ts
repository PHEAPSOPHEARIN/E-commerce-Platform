import 'reflect-metadata';
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { refuseOldLayout } from './database';
import { PUBLIC_DIR } from './products';

async function bootstrap() {
  await refuseOldLayout();
  // rawBody: payment signatures are checked against the exact bytes received.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  // Product photos: backend/public/img/buds.jpg is served at /img/buds.jpg.
  app.useStaticAssets(PUBLIC_DIR);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.enableCors({ origin: (process.env.CORS_ORIGINS ?? '').split(',').filter(Boolean) });
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`API ready on http://localhost:${port}/api`);
}

bootstrap().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
