import { Injectable, Logger } from '@nestjs/common';

/** Envoi SMS. Implémentation console par défaut ; brancher un fournisseur (Twilio, OVH, Vonage…) ici. */
@Injectable()
export class SmsService {
  private readonly logger = new Logger('SMS');
  async send(to: string, text: string) {
    this.logger.log(`→ ${to.slice(0, 5)}***** : ${text}`);
  }
}
