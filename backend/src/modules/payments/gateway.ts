export interface CreatePaymentInput {
  amountCents: number;
  currency: string;
  applicationFeeCents: number;
  destinationAccountId?: string | null;
  idempotencyKey: string;
  description: string;
  metadata: Record<string, string>;
  receiptEmail?: string | null;
}

export interface GatewayEvent {
  id: string;
  type: 'payment.succeeded' | 'payment.failed' | 'refund.succeeded' | 'refund.failed' | 'payout.paid' | 'payout.failed' | 'account.updated' | 'other';
  gatewayPaymentId?: string;
  gatewayRefundId?: string;
  gatewayTransferId?: string;
  accountId?: string;
  feeCents?: number;
  failureReason?: string;
  raw: unknown;
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

/** Abstraction du prestataire de paiement marketplace (§21.6). */
export interface PaymentGateway {
  readonly name: string;
  createConnectedAccount(input: { email?: string | null; businessType: 'individual' | 'company'; providerId: string }): Promise<{ accountId: string }>;
  onboardingLink(accountId: string, returnUrl: string, refreshUrl: string): Promise<{ url: string }>;
  createPayment(input: CreatePaymentInput): Promise<{ gatewayPaymentId: string; clientSecret: string }>;
  refund(input: { gatewayPaymentId: string; amountCents: number; idempotencyKey: string; refundApplicationFee: boolean }): Promise<{ gatewayRefundId: string; pending: boolean }>;
  /** Vérifie la signature et normalise l'événement (REG-037). Lève une erreur si la signature est invalide. */
  parseWebhook(rawBody: Buffer, signature: string | undefined): GatewayEvent;
}
