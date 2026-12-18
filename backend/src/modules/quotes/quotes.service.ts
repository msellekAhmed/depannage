import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, PriceType, QuoteItem, QuoteItemKind, QuoteKind, Service, ServiceRequest } from '@prisma/client';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { DomainError, Errors } from '../../common/http/errors';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { announcedQuote, QuoteComputation, QuoteLine, reviseQuote } from '../../domain/pricing';
import { LifecycleService } from '../lifecycle/lifecycle.service';
import { NotificationsService } from '../notifications/notifications.service';

export const toLine = (i: QuoteItem): QuoteLine => ({
  kind: i.kind, label: i.label, quantity: i.quantity, unitPriceCents: i.unitPriceCents, totalHtCents: i.totalHtCents,
  vatRateBps: i.vatRateBps, isAdditional: i.isAdditional,
});

@Injectable()
export class QuotesService {
  constructor(
    private prisma: PrismaService,
    private lifecycle: LifecycleService,
    private notifications: NotificationsService,
  ) {}

  async create(tx: Tx, requestId: string, kind: QuoteKind, status: 'PROPOSED' | 'ACCEPTED', q: QuoteComputation, meta: { reason?: string; proposedById?: string; snapshot?: unknown }) {
    const last = await tx.quote.findFirst({ where: { requestId }, orderBy: { version: 'desc' }, select: { version: true } });
    return tx.quote.create({
      data: {
        requestId, version: (last?.version ?? 0) + 1, kind, priceType: q.priceType, status,
        subtotalHtCents: q.subtotalHtCents, vatCents: q.vatCents, totalTtcCents: q.totalTtcCents,
        reason: meta.reason, proposedById: meta.proposedById, respondedAt: status === 'ACCEPTED' ? new Date() : null,
        pricingSnapshot: { flags: q.flags, ...(meta.snapshot as object) } as Prisma.InputJsonValue,
        items: { create: q.items.map((i) => ({ kind: i.kind, label: i.label, quantity: i.quantity, unitPriceCents: i.unitPriceCents, totalHtCents: i.totalHtCents, vatRateBps: i.vatRateBps, isAdditional: i.isAdditional })) },
      },
      include: { items: true },
    });
  }

  currentAccepted(requestId: string, tx?: Tx) {
    return (tx ?? this.prisma).quote.findFirst({ where: { requestId, status: 'ACCEPTED' }, orderBy: { version: 'desc' }, include: { items: true } });
  }

  async currentAcceptedTotal(requestId: string): Promise<number | null> {
    return (await this.currentAccepted(requestId))?.totalTtcCents ?? null;
  }

  /**
   * Prix annoncé par le professionnel en acceptant la mission (prix libre, recommandation plateforme par défaut).
   * Il devient le prix convenu, réglé en espèces sur place ; toute hausse passe par un nouveau devis accepté (REG-024).
   */
  async announce(tx: Tx, after: (fn: () => unknown) => void, req: ServiceRequest & { service: Service }, priceCents: number, userId: string) {
    await tx.quote.updateMany({ where: { requestId: req.id, status: { in: ['ACCEPTED', 'PROPOSED'] } }, data: { status: 'SUPERSEDED' } });
    const q = announcedQuote(req.service.name, priceCents, req.service.vatRateBps, req.service.defaultPriceType);
    const quote = await this.create(tx, req.id, 'INITIAL', 'ACCEPTED', q, {
      reason: 'Prix annoncé par le dépanneur à l’acceptation', proposedById: userId,
      snapshot: { recommendedPriceCents: req.recommendedPriceCents, estimateMinCents: req.estimateMinCents, estimateMaxCents: req.estimateMaxCents },
    });
    await this.lifecycle.event(tx, req.id, 'price.announced', { type: 'PROVIDER', userId }, { priceCents, recommendedPriceCents: req.recommendedPriceCents });
    after(() => this.notifications.notify(req.customerId, 'PRICE_ANNOUNCED', 'Prix annoncé par votre dépanneur',
      `Prix annoncé : ${(priceCents / 100).toFixed(2).replace('.', ',')} € TTC, à régler directement au dépanneur sur place (espèces). Aucun frais de service.`,
      { requestId: req.id, quoteId: quote.id, priceCents: String(priceCents) }));
    return quote;
  }

  /** Proposition d'un nouveau devis après diagnostic (CLI-007, DEP-006). */
  async propose(u: AuthUser, requestId: string, dto: { reason: string; priceType?: PriceType; items: Array<{ kind: QuoteItemKind; label: string; quantity: number; unitPriceCents: number }> }) {
    const req = await this.prisma.serviceRequest.findUnique({ where: { id: requestId }, include: { service: true } });
    if (!req || !u.providerId || req.assignedProviderId !== u.providerId) throw Errors.notFound('Mission');
    const current = await this.currentAccepted(requestId);
    if (!current) throw Errors.invalid('NO_QUOTE', 'Aucun prix convenu');
    let revised: QuoteComputation;
    try {
      revised = reviseQuote({ items: current.items.map(toLine), totalTtcCents: current.totalTtcCents }, dto.items, req.service.vatRateBps, dto.priceType ?? 'FIXED');
    } catch (e) {
      throw Errors.invalid('QUOTE_INVALID', (e as Error).message);
    }
    return this.lifecycle.inTx(async (tx, after) => {
      await this.lifecycle.transition(tx, after, requestId, 'AWAITING_APPROVAL', { type: 'PROVIDER', userId: u.id }, { type: 'quote.proposed', expectFrom: ['DIAGNOSIS'] });
      const quote = await this.create(tx, requestId, 'REVISED', 'PROPOSED', revised, { reason: dto.reason, proposedById: u.id });
      after(() => this.notifications.notify(req.customerId, 'QUOTE_PROPOSED', 'Nouveau devis à valider', `Le dépanneur propose un nouveau prix : ${(quote.totalTtcCents / 100).toFixed(2).replace('.', ',')} € TTC, à régler sur place (motif : ${dto.reason}).`, { requestId, quoteId: quote.id }));
      return quote;
    });
  }

  async respond(u: AuthUser, quoteId: string, approve: boolean) {
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, include: { request: true } });
    if (!quote || (quote.request.customerId !== u.id && !isStaff(u))) throw Errors.notFound('Devis');
    if (quote.status !== 'PROPOSED') throw new DomainError('QUOTE_NOT_PENDING', 'Ce devis n’est plus en attente', HttpStatus.CONFLICT);
    return this.lifecycle.inTx(async (tx, after) => {
      const res = await tx.quote.updateMany({ where: { id: quoteId, status: 'PROPOSED' }, data: { status: approve ? 'ACCEPTED' : 'REJECTED', respondedAt: new Date(), responseById: u.id } });
      if (res.count !== 1) throw new DomainError('QUOTE_NOT_PENDING', 'Ce devis n’est plus en attente', HttpStatus.CONFLICT);
      if (approve) {
        await tx.quote.updateMany({ where: { requestId: quote.requestId, status: 'ACCEPTED', id: { not: quoteId } }, data: { status: 'SUPERSEDED' } });
        await this.lifecycle.transition(tx, after, quote.requestId, 'APPROVED', { type: 'CUSTOMER', userId: u.id }, { type: 'quote.approved', expectFrom: ['AWAITING_APPROVAL'], payload: { quoteId, totalTtcCents: quote.totalTtcCents } });
      } else {
        // Refus : retour au diagnostic. Seule la prestation initiale (devis accepté précédent) reste autorisée (REG-024, T13).
        await this.lifecycle.transition(tx, after, quote.requestId, 'DIAGNOSIS', { type: 'CUSTOMER', userId: u.id }, { type: 'quote.rejected', expectFrom: ['AWAITING_APPROVAL'], payload: { quoteId } });
      }
      const providerUser = quote.request.assignedProviderId ? await tx.providerProfile.findUnique({ where: { id: quote.request.assignedProviderId }, select: { userId: true } }) : null;
      if (providerUser) {
        after(() => this.notifications.notify(providerUser.userId, approve ? 'QUOTE_APPROVED' : 'QUOTE_REJECTED', approve ? 'Devis accepté' : 'Devis refusé',
          approve ? 'Le client a accepté le nouveau devis : vous pouvez réaliser l’intervention.' : 'Le client a refusé : réalisez uniquement la prestation initiale si elle est faisable, sinon déclarez l’intervention impossible.',
          { requestId: quote.requestId, quoteId }));
      }
      return { status: approve ? 'ACCEPTED' : 'REJECTED' };
    });
  }

  list(requestId: string) {
    return this.prisma.quote.findMany({ where: { requestId }, orderBy: { version: 'asc' }, include: { items: true } });
  }
}
