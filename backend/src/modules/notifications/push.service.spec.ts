import { generateKeyPairSync } from 'crypto';
import { AppConfig } from '../../config/app-config';
import { PushService } from './push.service';

/** Envoi des notifications push (Firebase Cloud Messaging HTTP v1), Google simulé. */
describe('PushService', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const sa = { client_email: 'firebase-adminsdk@towzly.iam.gserviceaccount.com', private_key: privateKey, project_id: 'towzly' };
  const cfg = (b64: string) => ({ fcmServiceAccountB64: b64 }) as unknown as AppConfig;
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('sans compte de service : simulé, aucun appel réseau', async () => {
    const f = jest.fn();
    global.fetch = f as unknown as typeof fetch;
    const s = new PushService(cfg(''));
    expect(s.enabled).toBe(false);
    expect(await s.send(['t1'], 'Titre', 'Texte', {})).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });

  it('envoie à chaque téléphone sur le canal « Dépannages » et signale les jetons périmés', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    global.fetch = jest.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.startsWith('https://oauth2.googleapis.com')) return { json: async () => ({ access_token: 'ya29.test', expires_in: 3600 }) } as Response;
      const token = JSON.parse(String(init.body)).message.token;
      return { status: token === 'perime' ? 404 : 200 } as Response;
    }) as unknown as typeof fetch;
    const s = new PushService(cfg(Buffer.from(JSON.stringify(sa)).toString('base64')));
    expect(s.enabled).toBe(true);

    const invalid = await s.send(['bon', 'perime'], 'Nouvelle mission disponible', 'Démarrage batterie à 3 km', { requestId: 'r1', type: 'MISSION_OFFER' });
    expect(invalid).toEqual(['perime']);

    const oauth = calls.filter((c) => c.url.startsWith('https://oauth2.googleapis.com'));
    expect(oauth).toHaveLength(1);
    const assertion = new URLSearchParams(String(oauth[0].init.body)).get('assertion')!;
    const claims = JSON.parse(Buffer.from(assertion.split('.')[1], 'base64url').toString());
    expect(claims).toMatchObject({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging' });

    const sends = calls.filter((c) => c.url === 'https://fcm.googleapis.com/v1/projects/towzly/messages:send');
    expect(sends).toHaveLength(2);
    expect((sends[0].init.headers as Record<string, string>).authorization).toBe('Bearer ya29.test');
    const msg = JSON.parse(String(sends[0].init.body)).message;
    expect(msg).toMatchObject({
      token: 'bon',
      notification: { title: 'Nouvelle mission disponible', body: 'Démarrage batterie à 3 km' },
      data: { requestId: 'r1', type: 'MISSION_OFFER' },
      android: { priority: 'high', notification: { channel_id: 'towzly_alerts', default_sound: true } },
    });

    // Jeton d'accès Google réutilisé tant qu'il est valide
    await s.send(['bon'], 'A', 'B', {});
    expect(calls.filter((c) => c.url.startsWith('https://oauth2.googleapis.com'))).toHaveLength(1);
  });
});
