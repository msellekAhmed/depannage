import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Payment, Prisma } from '@prisma/client';
import { AppConfig } from '../../config/app-config';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { DomainError, Errors } from '../../common/http/errors';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { commissionReversalFor, computeSettlement, resolveCommissionRule } from '../../domain/commission';
import { InvoicesService } from '../invoices/invoices.service';
import { LifecycleService } from '../lifecycle/lifecycle.service';
import { NotificationsService } from '../notifications/notifications.service';
import { QuotesService } from '../quotes/quotes.service';
import { FakeGateway } from './fake.gateway';
import { GatewayEvent, PAYMENT_GATEWAY, PaymentGateway } from './gateway';

export interface SettlementSnapshot {
  kind: 'SERVICE' | 'CANCELLATION_FEE';
  ruleId: string | null;
  rateBps: number;
  fixedCents: number;
  baseCents: number;
  commissionHtCents: number;
  commissionVatCents: number;
  applicationFeeCents: number;
  payoutCents: number;
  providerId: string | null;
  companyId: string | null;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger('Payments');

  constructor(
    private prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY) private gateway: PaymentGateway,
    private quotes: QuotesService,
    private lifecycle: LifecycleService,
    private notifications: NotificationsService,
    private invoices: InvoicesService,
    private audit: AuditService,
    private cfg: AppConfig,
  ) {}

  /**
   * Prépare le paiement d'une intervention terminée : montant = dernier devis ACCEPTÉ (jamais un supplément
   * non approuvé, T13). Le taux de commission est résolu et figé maintenant (REG-030). Idempotent.
   */
  async prepareForRequest(tx: Tx, requestId: string): Promise<Payment> {
    const quote = await this.quotes.currentAccepted(requestId, tx);
    if (!quote) throw Errors.invalid('NO_ACCEPTED_QUOTE', 'Aucun devis accepté');
    const existing = await tx.payment.findFirst({ where: { requestId, quoteId: quote.id, status: { in: ['REQUIRES_PAYMENT', 'PROCESSING', 'SUCCEEDED'] } } });
    if (existing) return existing;
    const req = await tx.serviceRequest.findUniqueOrThrow({ where: { id: requestId }, include: { intervention: true } });
    const provider = await tx.providerProfile.findUniqueOrThrow({ where: { id: req.assignedProviderId! }, include: { company: true } });
    const rules = await tx.commissionRule.findMany();
    const rule = resolveCommissionRule(rules, { providerId: provider.id, companyId: provider.companyId, serviceId: req.serviceId, at: new Date() });
    const split = { providerHtCents: 0, providerVatCents: 0, platformFeeHtCents: 0, platformFeeVatCents: 0 };
    for (const i of quote.items) {
      const v = Math.round((i.totalHtCents * i.vatRateBps) / 10_000);
      if (i.platformFee) { split.platformFeeHtCents += i.totalHtCents; split.platformFeeVatCents += v; }
      else { split.providerHtCents += i.totalHtCents; split.providerVatCents += v; }
    }
    const s = computeSettlement({ ...split, rateBps: rule?.rateBps ?? 0, fixedCents: rule?.fixedCents ?? 0 });
    const snapshot: SettlementSnapshot = {
      kind: 'SERVICE', ruleId: rule?.id ?? null, rateBps: rule?.rateBps ?? 0, fixedCents: rule?.fixedCents ?? 0, baseCents: split.providerHtCents,
      commissionHtCents: s.commissionHtCents, commissionVatCents: s.commissionVatCents, applicationFeeCents: s.applicationFeeCents, payoutCents: s.payoutCents,
      providerId: provider.id, companyId: provider.companyId,
    };
    return tx.payment.create({
      data: {
        requestId, quoteId: quote.id, amountCents: quote.totalTtcCents, currency: quote.currency, gateway: this.gateway.name,
        idempotencyKey: `pay_${requestId}_${quote.id}`, applicationFeeCents: s.applicationFeeCents,
        settlementSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        destinationAccount: provider.company?.stripeAccountId ?? provider.stripeAccountId,
      },
    });
  }

  /** Frais d'annulation (REG-033) : pas de commission automatique (REG-032), reversés au professionnel. */
  private async prepareCancellationFee(requestId: string): Promise<Payment> {
    const req = await this.prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
    const existing = await this.prisma.payment.findFirst({ where: { requestId, quoteId: null, status: { in: ['REQUIRES_PAYMENT', 'PROCESSING', 'SUCCEEDED'] } } });
    if (existing) return existing;
    const provider = req.assignedProviderId ? await this.prisma.providerProfile.findUnique({ where: { id: req.assignedProviderId }, include: { company: true } }) : null;
    const snapshot: SettlementSnapshot = {
      kind: 'CANCELLATION_FEE', ruleId: null, rateBps: 0, fixedCents: 0, baseCents: req.cancellationFeeCents, commissionHtCents: 0, commissionVatCents: 0,
      applicationFeeCents: provider ? 0 : req.cancellationFeeCents, payoutCents: provider ? req.cancellationFeeCents : 0, providerId: provider?.id ?? null, companyId: provider?.companyId ?? null,
    };
    return this.prisma.payment.create({
      data: {
        requestId, amountCents: req.cancellationFeeCents, currency: 'EUR', gateway: this.gateway.name, idempotencyKey: `fee_${requestId}`,
        applicationFeeCents: snapshot.applicationFeeCents, settlementSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        destinationAccount: provider?.company?.stripeAccountId ?? provider?.stripeAccountId,
      },
    });
  }

  /** Initialise le paiement côté prestataire et renvoie le secret client (carte, Apple Pay, Google Pay). */
  async checkout(u: AuthUser, requestId: string) {
    const req = await this.prisma.serviceRequest.findUnique({ where: { id: requestId }, include: { customer: true, service: true } });
    if (!req || req.customerId !== u.id) throw Errors.notFound('Demande');
    let payment: Payment;
    if (req.status === 'PAYMENT_PENDING') {
      payment = await this.prisma.$transaction((tx) => this.prepareForRequest(tx, requestId));
    } else if ((req.status === 'CANCELLED' || req.status === 'FAILED') && req.cancellationFeeCents > 0) {
      payment = await this.prepareCancellationFee(requestId);
    } else {
      throw Errors.invalid('NOTHING_TO_PAY', 'Aucun paiement attendu pour cette demande');
    }
    if (payment.status === 'SUCCEEDED') throw Errors.conflict('ALREADY_PAID', 'Déjà payé');
    // Création chez le prestataire hors transaction ; la clé d'idempotence empêche tout double encaissement (REG-038)
    const gw = await this.gateway.createPayment({
      amountCents: payment.amountCents, currency: payment.currency, applicationFeeCents: payment.applicationFeeCents,
      destinationAccountId: payment.destinationAccount, idempotencyKey: payment.idempotencyKey,
      description: `${req.service.name} — ${req.reference}`, metadata: { paymentId: payment.id, requestId, reference: req.reference }, receiptEmail: req.customer.email,
    });
    if (payment.gatewayPaymentId !== gw.gatewayPaymentId) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { gatewayPaymentId: gw.gatewayPaymentId, status: 'REQUIRES_PAYMENT' } });
    }
    return { paymentId: payment.id, gateway: this.gateway.name, clientSecret: gw.clientSecret, amountCents: payment.amountCents, currency: payment.currency };
  }

  async get(u: AuthUser, id: string) {
    const p = await this.prisma.payment.findUnique({ where: { id }, include: { request: { select: { customerId: true, assignedProviderId: true, reference: true } }, refunds: true } });
    if (!p || (p.request.customerId !== u.id && p.request.assignedProviderId !== u.providerId && !isStaff(u))) throw Errors.notFound('Paiement');
    const { settlementSnapshot, destinationAccount, ...rest } = p;
    return isStaff(u) ? p : (void settlementSnapshot, void destinationAccount, rest);
  }

  // ───────────── Webhooks (REG-036/037/038) ─────────────

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    let ev: GatewayEvent;
    try {
      ev = this.gateway.parseWebhook(rawBody ?? Buffer.alloc(0), signature);
    } catch (e) {
      this.logger.warn(`Webhook rejeté : ${(e as Error).message}`);
      throw new DomainError('WEBHOOK_SIGNATURE_INVALID', 'Signature invalide', HttpStatus.BAD_REQUEST);
    }
    try {
      await this.prisma.paymentWebhookEvent.create({ data: { id: ev.id, gateway: this.gateway.name, type: ev.type, payload: ev.raw as Prisma.InputJsonValue } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const prev = await this.prisma.paymentWebhookEvent.findUnique({ where: { id: ev.id } });
        if (prev?.processedAt) return { received: true, duplicate: true };
      } else throw e;
    }
    try {
      await this.process(ev);
      await this.prisma.paymentWebhookEvent.update({ where: { id: ev.id }, data: { processedAt: new Date(), error: null } });
    } catch (e) {
      await this.prisma.paymentWebhookEvent.update({ where: { id: ev.id }, data: { error: (e as Error).message } });
      throw e; // le prestataire réessaiera
    }
    return { received: true };
  }

  private async process(ev: GatewayEvent) {
    switch (ev.type) {
      case 'payment.succeeded':
        return this.onSucceeded(ev.gatewayPaymentId!, ev.feeCents);
      case 'payment.failed':
        return this.onFailed(ev.gatewayPaymentId!, ev.failureReason);
      case 'refund.succeeded':
      case 'refund.failed':
        await this.prisma.refund.updateMany({ where: { gatewayRefundId: ev.gatewayRefundId }, data: { status: ev.type === 'refund.succeeded' ? 'SUCCEEDED' : 'FAILED' } });
        return;
      case 'payout.paid':
      case 'payout.failed': {
        if (!ev.accountId) return;
        const status = ev.type === 'payout.paid' ? 'PAID' : 'FAILED';
        await this.prisma.payout.updateMany({
          where: { status: 'IN_TRANSIT', OR: [{ provider: { stripeAccountId: ev.accountId } }, { company: { stripeAccountId: ev.accountId } }] },
          data: { status, paidAt: status === 'PAID' ? new Date() : null },
        });
        return;
      }
      default:
        return;
    }
  }

  private async onSucceeded(gatewayPaymentId: string, gatewayFeeCents?: number) {
    const payment = await this.prisma.payment.findUnique({ where: { gatewayPaymentId } });
    if (!payment) throw new Error(`Paiement inconnu ${gatewayPaymentId}`);
    if (payment.status === 'SUCCEEDED' || payment.status === 'REFUNDED' || payment.status === 'PARTIALLY_REFUNDED') return;
    const snap = payment.settlementSnapshot as unknown as SettlementSnapshot;
    await this.lifecycle.inTx(async (tx, after) => {
      const res = await tx.payment.updateMany({ where: { id: payment.id, status: { in: ['REQUIRES_PAYMENT', 'PROCESSING', 'FAILED'] } }, data: { status: 'SUCCEEDED', paidAt: new Date(), gatewayFeeCents } });
      if (res.count !== 1) return;
      const req = await tx.serviceRequest.findUniqueOrThrow({ where: { id: payment.requestId } });
      if (req.status === 'PAYMENT_PENDING') {
        await this.lifecycle.transition(tx, after, req.id, 'PAID', { type: 'SYSTEM' }, { type: 'payment.confirmed', payload: { paymentId: payment.id, amountCents: payment.amountCents } });
      } else {
        await this.lifecycle.event(tx, req.id, 'payment.confirmed', { type: 'SYSTEM' }, { paymentId: payment.id, kind: snap.kind });
      }
      if (snap.kind === 'SERVICE' && snap.providerId) {
        await tx.commission.create({
          data: { requestId: req.id, paymentId: payment.id, providerId: snap.providerId, companyId: snap.companyId, ruleId: snap.ruleId, baseCents: snap.baseCents, rateBps: snap.rateBps, fixedCents: snap.fixedCents, amountCents: snap.commissionHtCents },
        });
      }
      if (snap.payoutCents > 0 && snap.providerId) {
        const fake = this.gateway.name === 'fake';
        await tx.payout.create({
          data: {
            providerId: snap.companyId ? null : snap.providerId, companyId: snap.companyId, paymentId: payment.id, amountCents: snap.payoutCents,
            status: fake ? 'PAID' : 'IN_TRANSIT', paidAt: fake ? new Date() : null,
          },
        });
      }
      after(() => this.invoices.generateForPayment(payment.id));
      after(() => this.notifications.notify(req.customerId, 'PAYMENT_SUCCEEDED', 'Paiement confirmé', `Votre paiement de ${(payment.amountCents / 100).toFixed(2)} € est confirmé. Votre facture est disponible.`, { requestId: req.id, paymentId: payment.id }));
      if (req.assignedProviderId) {
        const p = await tx.providerProfile.findUniqueOrThrow({ where: { id: req.assignedProviderId } });
        after(() => this.notifications.notify(p.userId, 'PAYMENT_SUCCEEDED', 'Paiement reçu', `Mission ${req.reference} payée. Montant net : ${(snap.payoutCents / 100).toFixed(2)} €.`, { requestId: req.id }));
      }
    });
  }

  private async onFailed(gatewayPaymentId: string, reason?: string) {
    const p = await this.prisma.payment.findUnique({ where: { gatewayPaymentId }, include: { request: true } });
    if (!p || p.status === 'SUCCEEDED') return;
    await this.prisma.payment.update({ where: { id: p.id }, data: { status: 'FAILED', failureReason: reason?.slice(0, 500) } });
    await this.lifecycle.event(null, p.requestId, 'payment.failed', { type: 'SYSTEM' }, { paymentId: p.id, reason });
    await this.notifications.notify(p.request.customerId, 'PAYMENT_FAILED', 'Paiement refusé', 'Votre paiement n’a pas abouti. Veuillez réessayer avec un autre moyen de paiement.', { requestId: p.requestId, paymentId: p.id });
  }

  /** Simulation de paiement (développement uniquement) — passe par la vérification de signature. */
  async simulate(paymentId: string, outcome: 'succeeded' | 'failed') {
    if (this.cfg.isProd || this.gateway.name !== 'fake') throw Errors.forbidden('Indisponible');
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!p?.gatewayPaymentId) throw Errors.invalid('CHECKOUT_REQUIRED', 'Initialisez d’abord le paiement (checkout)');
    const body = JSON.stringify({ id: `evt_fake_${Date.now()}_${Math.random().toString(36).slice(2)}`, type: outcome === 'succeeded' ? 'payment.succeeded' : 'payment.failed', gatewayPaymentId: p.gatewayPaymentId, feeCents: Math.round(p.amountCents * 0.014) + 25, failureReason: outcome === 'failed' ? 'Carte refusée (simulation)' : undefined });
    return this.handleWebhook(Buffer.from(body), FakeGateway.sign(this.cfg.fakeWebhookSecret, body));
  }

  // ───────────── Remboursements (REG-034, T18) ─────────────

  async refund(u: AuthUser, paymentId: string, amountCents: number, reason: string) {
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { commission: true, payouts: true } });
    if (!p) throw Errors.notFound('Paiement');
    if (!['SUCCEEDED', 'PARTIALLY_REFUNDED'].includes(p.status) || !p.gatewayPaymentId) throw Errors.invalid('NOT_REFUNDABLE', 'Paiement non remboursable');
    if (amountCents <= 0 || amountCents > p.amountCents - p.refundedCents) throw Errors.invalid('REFUND_AMOUNT_INVALID', 'Montant de remboursement invalide');
    const gw = await this.gateway.refund({ gatewayPaymentId: p.gatewayPaymentId, amountCents, idempotencyKey: `refund_${p.id}_${p.refundedCents}_${amountCents}`, refundApplicationFee: true });
    const snap = p.settlementSnapshot as unknown as SettlementSnapshot;
    const commissionReversal = p.commission ? commissionReversalFor(amountCents, p.amountCents, p.commission.amountCents, p.commission.reversedCents) : 0;
    const payoutReversal = Math.round((snap.payoutCents * amountCents) / p.amountCents);
    const refund = await this.prisma.$transaction(async (tx) => {
      const r = await tx.refund.create({ data: { paymentId: p.id, amountCents, reason, status: gw.pending ? 'PENDING' : 'SUCCEEDED', gatewayRefundId: gw.gatewayRefundId, commissionReversalCents: commissionReversal, requestedById: u.id } });
      const refunded = p.refundedCents + amountCents;
      await tx.payment.update({ where: { id: p.id }, data: { refundedCents: refunded, status: refunded >= p.amountCents ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
      if (p.commission && commissionReversal > 0) {
        const reversed = p.commission.reversedCents + commissionReversal;
        await tx.commission.update({ where: { id: p.commission.id }, data: { reversedCents: reversed, status: reversed >= p.commission.amountCents ? 'REVERSED' : 'PARTIALLY_REVERSED' } });
      }
      if (payoutReversal > 0 && snap.providerId) {
        await tx.payout.create({ data: { providerId: snap.companyId ? null : snap.providerId, companyId: snap.companyId, paymentId: p.id, amountCents: -payoutReversal, status: 'REVERSED' } });
      }
      await tx.interventionEvent.create({ data: { requestId: p.requestId, type: 'payment.refunded', actorId: u.id, actorRole: 'ADMIN', payload: { refundId: r.id, amountCents, commissionReversal, payoutReversal, reason } } });
      return r;
    });
    await this.audit.log(u, 'payment.refund', 'payment', p.id, { after: { refundId: refund.id, amountCents, reason, commissionReversal, payoutReversal } });
    await this.invoices.creditNote(p.id, amountCents, reason).catch((e) => this.logger.error(`Avoir : ${e.message}`));
    return refund;
  }
}
