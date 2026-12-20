import { countryMiddleware } from './common/context/request-context';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppConfig } from './config/app-config';

export function configureApp(app: INestApplication) {
  const cfg = app.get(AppConfig);
  app.use(helmet());
  app.use(countryMiddleware);
  app.enableCors({ origin: cfg.corsOrigins, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  return cfg;
}

export function buildOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('API Towzly — marketplace de dépannage automobile')
    .setDescription(
      'API REST du MVP. Erreurs normalisées `{ code, message, details }`. Montants en centimes d’euro. ' +
        'Authentification Bearer (JWT, 15 min) + refresh token rotatif. Temps réel : Socket.IO namespace `/rt` ' +
        '(événements request:status, tracking:update, message:new, offer:new, notification).',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}
