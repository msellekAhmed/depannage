import { HttpStatus, Injectable } from '@nestjs/common';
import { randomInt } from 'crypto';
import { AppConfig } from '../../config/app-config';
import { CryptoService } from '../../common/crypto/crypto.service';
import { DomainError } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { MailService } from './mail.service';
import { SmsService } from './sms.service';

export type OtpPurpose = 'verify' | 'reset' | 'guest' | 'login';

export interface OtpSent {
  otpSent: true;
  /** Canal utilisé : e-mail ou SMS */
  channel: 'email' | 'sms';
  /** Destination masquée, ex. a***@gmail.com ou +336*****78 */
  sentTo: string;
  devCode?: string;
}

const SUBJECT: Record<OtpPurpose, string> = {
  verify: 'Votre code de vérification Towzly',
  guest: 'Votre code de vérification Towzly',
  login: 'Votre code de connexion Towzly',
  reset: 'Réinitialisation de votre mot de passe Towzly',
};

/**
 * Codes à usage unique (6 chiffres, 5 min, 5 essais, 3 envois / 10 min), stockés hachés.
 * Le code est toujours rattaché au numéro de téléphone du compte ; il est envoyé par e-mail ou par SMS
 * selon VERIFICATION_CHANNEL.
 */
@Injectable()
export class OtpService {
  constructor(private redis: RedisService, private sms: SmsService, private mail: MailService, private prisma: PrismaService, private cfg: AppConfig) {}

  get channel() {
    return this.cfg.verificationChannel;
  }

  /** @param email destination si elle n'est pas encore enregistrée (invité) ; sinon lue sur le compte. */
  async send(phone: string, purpose: OtpPurpose, email?: string | null): Promise<OtpSent> {
    const channel = this.channel;
    let to = email ?? null;
    if (channel === 'email' && !to) to = (await this.prisma.user.findUnique({ where: { phone }, select: { email: true } }))?.email ?? null;
    if (channel === 'email' && !to) throw new DomainError('EMAIL_REQUIRED', 'Aucune adresse e-mail n’est associée à ce compte', HttpStatus.BAD_REQUEST);

    const sent = await this.redis.hit(`otp-rate:${phone}`, 600);
    if (sent > 3) throw new DomainError('OTP_RATE_LIMIT', 'Trop de codes envoyés, réessayez dans quelques minutes', HttpStatus.TOO_MANY_REQUESTS);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis.setJson(`otp:${purpose}:${phone}`, { h: CryptoService.sha256(`${phone}:${code}`), tries: 0 }, 300);
    if (channel === 'email') {
      await this.mail.send(to!, SUBJECT[purpose], `Votre code Towzly est ${code}\nIl expire dans 5 minutes. Ne le communiquez à personne.`);
    } else {
      await this.sms.send(phone, `Towzly : votre code de vérification est ${code}. Il expire dans 5 minutes.`);
    }
    return { otpSent: true, channel, sentTo: channel === 'email' ? MailService.mask(to!) : `${phone.slice(0, 5)}*****${phone.slice(-2)}`, ...(this.cfg.otpDevEcho ? { devCode: code } : {}) };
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

  /** Champ de vérification à renseigner une fois le code validé. */
  verifiedField(): { phoneVerifiedAt: Date } | { emailVerifiedAt: Date } {
    return this.channel === 'email' ? { emailVerifiedAt: new Date() } : { phoneVerifiedAt: new Date() };
  }
}

/** Compte vérifié par l'un ou l'autre canal. */
export const isVerified = (u: { phoneVerifiedAt: Date | null; emailVerifiedAt: Date | null }) => !!(u.phoneVerifiedAt || u.emailVerifiedAt);
