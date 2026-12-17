import Stripe from 'stripe';
import { CreatePaymentInput, GatewayEvent, PaymentGateway } from './gateway';

/**
 * Stripe Connect — « destination charges » : la plateforme encaisse, prélève application_fee_amount
 * (commission + frais de service) et transfère le solde au compte connecté du professionnel.
 * Le circuit des fonds doit être validé juridiquement avant mise en production (§21.6).
 */
export class StripeGateway implements PaymentGateway {
  readonly name = 'stripe';
  private stripe: Stripe;

  constructor(secretKey: string, private webhookSecret: string) {
    this.stripe = new Stripe(secretKey);
  }

  async createConnectedAccount(input: { email?: string | null; businessType: 'individual' | 'company'; providerId: string }) {
    const acct = await this.stripe.accounts.create({
      type: 'express', country: 'FR', email: input.email ?? undefined, business_type: input.businessType,
      capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
      metadata: { providerId: input.providerId },
    });
    return { accountId: acct.id };
  }

  async onboardingLink(accountId: string, returnUrl: string, refreshUrl: string) {
    const link = await this.stripe.accountLinks.create({ account: accountId, return_url: returnUrl, refresh_url: refreshUrl, type: 'account_onboarding' });
    return { url: link.url };
  }

  async createPayment(i: CreatePaymentInput) {
    const pi = await this.stripe.paymentIntents.create(
      {
        amount: i.amountCents, currency: i.currency.toLowerCase(), description: i.description, metadata: i.metadata,
        receipt_email: i.receiptEmail ?? undefined,
        automatic_payment_methods: { enabled: true }, // carte, Apple Pay, Google Pay
        ...(i.destinationAccountId ? { application_fee_amount: i.applicationFeeCents, transfer_data: { destination: i.destinationAccountId } } : {}),
      },
      { idempotencyKey: i.idempotencyKey },
    );
    return { gatewayPaymentId: pi.id, clientSecret: pi.client_secret! };
  }

  async refund(i: { gatewayPaymentId: string; amountCents: number; idempotencyKey: string; refundApplicationFee: boolean }) {
    const r = await this.stripe.refunds.create(
      { payment_intent: i.gatewayPaymentId, amount: i.amountCents, reverse_transfer: true, refund_application_fee: i.refundApplicationFee },
      { idempotencyKey: i.idempotencyKey },
    );
    return { gatewayRefundId: r.id, pending: r.status !== 'succeeded' };
  }

  parseWebhook(rawBody: Buffer, signature: string | undefined): GatewayEvent {
    if (!signature) throw new Error('Signature manquante');
    const ev = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    const obj = ev.data.object as unknown as Record<string, unknown>;
    switch (ev.type) {
      case 'payment_intent.succeeded':
        return { id: ev.id, type: 'payment.succeeded', gatewayPaymentId: obj.id as string, raw: ev };
      case 'payment_intent.payment_failed':
        return { id: ev.id, type: 'payment.failed', gatewayPaymentId: obj.id as string, failureReason: (obj.last_payment_error as { message?: string } | null)?.message, raw: ev };
      case 'refund.updated':
      case 'charge.refund.updated':
        return { id: ev.id, type: obj.status === 'succeeded' ? 'refund.succeeded' : obj.status === 'failed' ? 'refund.failed' : 'other', gatewayRefundId: obj.id as string, raw: ev };
      case 'payout.paid':
        return { id: ev.id, type: 'payout.paid', gatewayTransferId: obj.id as string, accountId: ev.account, raw: ev };
      case 'payout.failed':
        return { id: ev.id, type: 'payout.failed', gatewayTransferId: obj.id as string, accountId: ev.account, raw: ev };
      case 'account.updated':
        return { id: ev.id, type: 'account.updated', accountId: obj.id as string, raw: ev };
      default:
        return { id: ev.id, type: 'other', raw: ev };
    }
  }
}
