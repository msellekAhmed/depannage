import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { buildOpenApi, configureApp } from './bootstrap';

async function bootstrap() {
  // rawBody : nécessaire à la vérification de signature des webhooks de paiement
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const cfg = configureApp(app);
  if (!cfg.isProd) SwaggerModule.setup('docs', app, buildOpenApi(app));
  app.enableShutdownHooks();
  await app.listen(cfg.port);
  Logger.log(`API prête sur http://localhost:${cfg.port} — documentation : /docs`, 'Bootstrap');
}
bootstrap();
