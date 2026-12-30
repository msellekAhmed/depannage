import { Injectable, Logger } from '@nestjs/common';
import { createSign } from 'crypto';
import { AppConfig } from '../../config/app-config';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

/** Firebase Cloud Messaging HTTP v1 (iOS via APNs + Android). Sans configuration : journalisation seule. */
@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  private sa: ServiceAccount | null = null;
  private token: { value: string; exp: number } | null = null;

  constructor(cfg: AppConfig) {
    if (cfg.fcmServiceAccountB64) this.sa = JSON.parse(Buffer.from(cfg.fcmServiceAccountB64, 'base64').toString('utf8'));
  }

  get enabled() {
    return !!this.sa;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.exp > Date.now() + 60_000) return this.token.value;
    const sa = this.sa!;
    const now = Math.floor(Date.now() / 1000);
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
    const sig = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
    });
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, exp: Date.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  /** Retourne la liste des jetons invalides (à purger). */
  async send(tokens: string[], title: string, body: string, data: Record<string, string>): Promise<string[]> {
    if (!this.sa) {
      this.logger.debug(`[push simulé] ${title} — ${body}`);
      return [];
    }
    const invalid: string[] = [];
    const access = await this.accessToken();
    await Promise.all(
      tokens.map(async (token) => {
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${this.sa!.project_id}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
          body: JSON.stringify({ message: { token, notification: { title, body }, data, android: { priority: 'high', notification: { channel_id: 'towzly_alerts', default_sound: true } }, apns: { payload: { aps: { sound: 'default' } } } } }),
        }).catch((e) => {
          this.logger.warn(`FCM: ${e}`);
          return null;
        });
        if (res && (res.status === 404 || res.status === 400)) invalid.push(token);
      }),
    );
    return invalid;
  }
}
