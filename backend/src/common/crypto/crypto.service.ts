import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { AppConfig } from '../../config/app-config';

/** Chiffrement AES-256-GCM des données sensibles (secrets MFA…) — §24 « protections renforcées ». */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(cfg: AppConfig) {
    this.key = cfg.dataEncryptionKey
      ? Buffer.from(cfg.dataEncryptionKey, 'base64')
      : createHash('sha256').update('dev-only-insecure-key').digest();
    if (this.key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY doit faire 32 octets (base64)');
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
  }

  decrypt(payload: string): string {
    const [v, iv, tag, data] = payload.split('.');
    if (v !== 'v1') throw new Error('Format chiffré inconnu');
    const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  }

  static sha256(s: string | Buffer): string {
    return createHash('sha256').update(s).digest('hex');
  }
}
