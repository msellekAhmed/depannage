import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { CreatePaymentInput, GatewayEvent, PaymentGateway } from './gateway';

/**
 * Passerelle simulée (développement / tests uniquement — refusée en production par AppConfig).
 * Les webhooks sont signés HMAC-SHA256 et passent par le même chemin de vérification que Stripe.
 */
export class FakeGateway implements PaymentGateway {
  readonly name = 'fake';
  private idem = new Map<string, { gatewayPaymentId: string; clientSecret: string }>();

  constructor(private secret: string) {}

  static sign(secret: string, body: string) {
    return createHmac('sha256', secret).update(body).digest('hex');
  }

  async createConnectedAccount() {
    return { accountId: `acct_fake_${randomBytes(6).toString('hex')}` };
  }
  async onboardingLink(accountId: string, returnUrl: string) {
    return { url: `${returnUrl}?fake_onboarding=${accountId}` };
  }
  async createPayment(i: CreatePaymentInput) {
    const existing = this.idem.get(i.idempotencyKey);
    if (existing) return existing;
    const id = `pi_fake_${randomBytes(8).toString('hex')}`;
    const out = { gatewayPaymentId: id, clientSecret: `${id}_secret_${randomBytes(6).toString('hex')}` };
    this.idem.set(i.idempotencyKey, out);
    return out;
  }
  async refund() {
    return { gatewayRefundId: `re_fake_${randomBytes(8).toString('hex')}`, pending: false };
  }
  parseWebhook(rawBody: Buffer, signature: string | undefined): GatewayEvent {
    const expected = Buffer.from(FakeGateway.sign(this.secret, rawBody.toString('utf8')));
    const got = Buffer.from(signature ?? '');
    if (expected.length !== got.length || !timingSafeEqual(expected, got)) throw new Error('Signature invalide');
    const ev = JSON.parse(rawBody.toString('utf8'));
    return { ...ev, raw: ev };
  }
}
