import { HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DomainError } from '../../common/http/errors';

type Provider = 'console' | 'brevo' | 'twilio';

/**
 * Envoi des SMS (codes de vérification).
 * - SMS_PROVIDER=brevo  : BREVO_API_KEY, SMS_SENDER (11 caractères alphanumériques max, ex. "Towzly")
 * - SMS_PROVIDER=twilio : TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, et TWILIO_FROM (numéro ou nom d'expéditeur)
 *                         ou TWILIO_MESSAGING_SERVICE_SID
 * - SMS_PROVIDER=console (défaut) : le SMS est seulement journalisé (développement).
 */
@Injectable()
export class SmsService implements OnModuleInit {
  private readonly logger = new Logger('SMS');
  private readonly provider = (process.env.SMS_PROVIDER || 'console') as Provider;
  private readonly sender = (process.env.SMS_SENDER || 'Towzly').slice(0, 11);

  onModuleInit() {
    if (!['console', 'brevo', 'twilio'].includes(this.provider)) throw new Error(`SMS_PROVIDER inconnu : ${this.provider}`);
    if (this.provider === 'brevo' && !process.env.BREVO_API_KEY) throw new Error('BREVO_API_KEY manquant');
    if (this.provider === 'twilio' && !(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID))) {
      throw new Error('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN et TWILIO_FROM (ou TWILIO_MESSAGING_SERVICE_SID) sont requis');
    }
    if (this.provider === 'console' && process.env.NODE_ENV === 'production' && process.env.VERIFICATION_CHANNEL === 'sms') {
      this.logger.warn('SMS_PROVIDER=console en production : aucun SMS ne sera envoyé, les utilisateurs ne pourront pas vérifier leur numéro.');
    }
  }

  async send(to: string, text: string) {
    if (this.provider === 'console') {
      this.logger.log(`→ ${to.slice(0, 5)}***** : ${text}`);
      return;
    }
    try {
      const res = this.provider === 'brevo' ? await this.brevo(to, text) : await this.twilio(to, text);
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    } catch (e) {
      this.logger.error(`Échec d'envoi (${this.provider}) vers ${to.slice(0, 5)}***** : ${(e as Error).message}`);
      throw new DomainError('SMS_FAILED', 'Le SMS n’a pas pu être envoyé, réessayez dans un instant', HttpStatus.BAD_GATEWAY);
    }
  }

  private brevo(to: string, text: string) {
    return fetch('https://api.brevo.com/v3/transactionalSMS/sms', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: this.sender, recipient: to.replace(/^\+/, ''), content: text, type: 'transactional' }),
      signal: AbortSignal.timeout(10_000),
    });
  }

  private twilio(to: string, text: string) {
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const form = new URLSearchParams({ To: to, Body: text });
    if (process.env.TWILIO_MESSAGING_SERVICE_SID) form.set('MessagingServiceSid', process.env.TWILIO_MESSAGING_SERVICE_SID);
    else form.set('From', process.env.TWILIO_FROM!);
    return fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
  }
}
