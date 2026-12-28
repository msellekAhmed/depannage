import { Injectable } from '@nestjs/common';

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
}

/** Configuration typée, lue une seule fois au démarrage (fail-fast). */
@Injectable()
export class AppConfig {
  readonly env = process.env.NODE_ENV ?? 'development';
  readonly isProd = this.env === 'production';
  readonly isTest = this.env === 'test';
  readonly port = Number(process.env.PORT ?? 4000);
  readonly publicWebUrl = process.env.PUBLIC_WEB_URL ?? 'http://localhost:3000';
  readonly corsOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim());
  readonly redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';

  readonly jwtAccessSecret = req('JWT_ACCESS_SECRET', this.isProd ? undefined : 'dev-access-secret-please-change-0000000000');
  readonly jwtRefreshSecret = req('JWT_REFRESH_SECRET', this.isProd ? undefined : 'dev-refresh-secret-please-change-000000000');
  readonly jwtAccessTtl = Number(process.env.JWT_ACCESS_TTL ?? 900);
  readonly jwtRefreshTtlDays = Number(process.env.JWT_REFRESH_TTL_DAYS ?? 30);
  readonly dataEncryptionKey = process.env.DATA_ENCRYPTION_KEY ?? '';
  readonly otpDevEcho = !this.isProd && process.env.OTP_DEV_ECHO !== 'false';
  /** Canal des codes de vérification (inscription, connexion, mot de passe oublié) : e-mail (défaut) ou SMS. */
  readonly verificationChannel: 'email' | 'sms' = process.env.VERIFICATION_CHANNEL === 'sms' ? 'sms' : 'email';

  readonly routingProvider = (process.env.ROUTING_PROVIDER ?? 'estimate') as 'estimate' | 'google' | 'mapbox';
  readonly googleMapsKey = process.env.GOOGLE_MAPS_API_KEY ?? '';
  readonly mapboxToken = process.env.MAPBOX_ACCESS_TOKEN ?? '';
  readonly fcmServiceAccountB64 = process.env.FCM_SERVICE_ACCOUNT_B64 ?? '';

  readonly storageDir = process.env.STORAGE_DIR ?? './storage';
  readonly maxUploadBytes = Number(process.env.MAX_UPLOAD_MB ?? 8) * 1024 * 1024;


  constructor() {
    if (process.env.VERIFICATION_CHANNEL && !['email', 'sms'].includes(process.env.VERIFICATION_CHANNEL)) {
      throw new Error(`VERIFICATION_CHANNEL doit valoir email ou sms (reçu : ${process.env.VERIFICATION_CHANNEL})`);
    }
    if (this.isProd) {
      if (!this.dataEncryptionKey) throw new Error('DATA_ENCRYPTION_KEY obligatoire en production');
    }
  }
}
