import { HttpStatus, Injectable } from '@nestjs/common';
import { randomInt } from 'crypto';
import { AppConfig } from '../../config/app-config';
import { CryptoService } from '../../common/crypto/crypto.service';
import { DomainError } from '../../common/http/errors';
import { RedisService } from '../../common/redis/redis.service';
import { SmsService } from './sms.service';

export type OtpPurpose = 'verify' | 'reset' | 'guest' | 'login';

/** Codes à usage unique (6 chiffres, 5 min, 5 essais, 3 envois / 10 min). Stockés hachés. */
@Injectable()
export class OtpService {
  constructor(private redis: RedisService, private sms: SmsService, private cfg: AppConfig) {}

  async send(phone: string, purpose: OtpPurpose): Promise<{ devCode?: string }> {
    const sent = await this.redis.hit(`otp-rate:${phone}`, 600);
    if (sent > 3) throw new DomainError('OTP_RATE_LIMIT', 'Trop de codes envoyés, réessayez dans quelques minutes', HttpStatus.TOO_MANY_REQUESTS);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis.setJson(`otp:${purpose}:${phone}`, { h: CryptoService.sha256(`${phone}:${code}`), tries: 0 }, 300);
    await this.sms.send(phone, `Towzly : votre code de vérification est ${code}. Il expire dans 5 minutes.`);
    return this.cfg.otpDevEcho ? { devCode: code } : {};
  }

  async verify(phone: string, purpose: OtpPurpose, code: string): Promise<void> {
    const key = `otp:${purpose}:${phone}`;
    const entry = await this.redis.getJson<{ h: string; tries: number }>(key);
    if (!entry) throw new DomainError('OTP_EXPIRED', 'Code expiré, demandez-en un nouveau', HttpStatus.BAD_REQUEST);
    if (entry.tries >= 5) {
      await this.redis.client.del(key);
      throw new DomainError('OTP_TOO_MANY_ATTEMPTS', 'Trop de tentatives', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (entry.h !== CryptoService.sha256(`${phone}:${code}`)) {
      const ttl = await this.redis.client.ttl(key);
      await this.redis.setJson(key, { ...entry, tries: entry.tries + 1 }, Math.max(ttl, 1));
      throw new DomainError('OTP_INVALID', 'Code incorrect', HttpStatus.BAD_REQUEST);
    }
    await this.redis.client.del(key);
  }
}
