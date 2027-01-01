import { HttpStatus, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DomainError } from '../../common/http/errors';

type Provider = 'console' | 'brevo';

/**
 * Envoi des e-mails (codes de vérification, invitations).
 * - MAIL_PROVIDER=brevo   : BREVO_API_KEY (la même clé que pour les SMS), expéditeur MAIL_FROM et MAIL_FROM_NAME.
 *                           L'adresse d'expédition doit appartenir à un domaine authentifié dans Brevo.
 * - MAIL_PROVIDER=console : l'e-mail est seulement journalisé (développement).
 * Sans MAIL_PROVIDER : brevo si BREVO_API_KEY est renseignée, sinon console.
 */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger('Mail');
  readonly provider = (process.env.MAIL_PROVIDER || (process.env.BREVO_API_KEY ? 'brevo' : 'console')) as Provider;
  readonly from = process.env.MAIL_FROM || `no-reply@${MailService.domain()}`;
  readonly fromName = process.env.MAIL_FROM_NAME || 'Towzly';

  private static domain() {
    try {
      return new URL(process.env.PUBLIC_WEB_URL || 'https://towzly.com').hostname.replace(/^www\./, '');
    } catch {
      return 'towzly.com';
    }
  }

  onModuleInit() {
    if (!['console', 'brevo'].includes(this.provider)) throw new Error(`MAIL_PROVIDER inconnu : ${this.provider}`);
    if (this.provider === 'brevo' && !process.env.BREVO_API_KEY) throw new Error('BREVO_API_KEY manquant pour MAIL_PROVIDER=brevo');
    if (this.provider === 'console' && process.env.NODE_ENV === 'production') {
      this.logger.warn('MAIL_PROVIDER=console en production : aucun e-mail ne sera envoyé.');
    }
  }

  async send(to: string, subject: string, text: string, html?: string) {
    if (this.provider === 'console') {
      this.logger.log(`→ ${MailService.mask(to)} : ${subject} — ${text}`);
      return;
    }
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': process.env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { name: this.fromName, email: this.from }, to: [{ email: to }], subject, textContent: text, htmlContent: html ?? MailService.html(text) }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    } catch (e) {
      this.logger.error(`Échec d'envoi (${this.provider}) vers ${MailService.mask(to)} : ${(e as Error).message}`);
      throw new DomainError('EMAIL_FAILED', 'L’e-mail n’a pas pu être envoyé, réessayez dans un instant', HttpStatus.BAD_GATEWAY);
    }
  }

  /** Mise en page simple aux couleurs de Towzly. */
  static html(text: string, footer = 'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.') {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = esc(text).replace(/\b(\d{6})\b/, '<strong style="font-size:28px;letter-spacing:6px;color:#0B2B2A">$1</strong>').replace(/\n/g, '<br>');
    // Texte arabe : e-mail affiché de droite à gauche
    const rtl = /[\u0600-\u06FF]/.test(text);
    return `<div${rtl ? ' dir="rtl"' : ''} style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#1c1917"><div style="font-size:22px;font-weight:900;color:#0B2B2A">Towzl<span style="color:#FF5A36">y</span></div><p style="font-size:15px;line-height:1.5">${body}</p>${footer ? `<p style="font-size:12px;color:#78716c">${esc(footer)}</p>` : ''}</div>`;
  }

  /** a***@gmail.com */
  static mask(email: string) {
    const [name, domain] = email.split('@');
    return `${name.slice(0, 1)}***@${domain ?? ''}`;
  }
}
