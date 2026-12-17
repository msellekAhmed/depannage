import { Injectable } from '@nestjs/common';
import { Prisma, RequestStatus, VerificationStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { Errors } from '../../common/http/errors';
import { paged } from '../../common/http/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DEFAULT_SETTINGS, SettingKey, SettingsService } from '../../common/settings/settings.service';
import { LifecycleService } from '../lifecycle/lifecycle.service';
import { NotificationsService } from '../notifications/notifications.service';
import { missingDocuments } from '../providers/eligibility.service';
import { EligibilityService } from '../providers/eligibility.service';
import { RequestsService } from '../requests/requests.service';
import {
  AuditQuery, CommissionRuleDto, DashboardQuery, DocumentReviewDto, FinanceQuery, PricingRuleDto, ProvidersQuery, RequestsQuery, ServiceDto, VerificationDecisionDto, ZoneDto,
} from './admin.dto';

const TRANSITIONS: Record<VerificationDecisionDto['action'], { from: VerificationStatus[]; to: VerificationStatus }> = {
  start_review: { from: ['SOUMIS'], to: 'EN_VERIFICATION' },
  approve: { from: ['SOUMIS', 'EN_VERIFICATION', 'EXPIRE'], to: 'APPROUVE' },
  reject: { from: ['SOUMIS', 'EN_VERIFICATION', 'COMPLEMENT_REQUIRED'], to: 'REFUSE' },
  request_complement: { from: ['SOUMIS', 'EN_VERIFICATION', 'APPROUVE', 'EXPIRE'], to: 'COMPLEMENT_REQUIRED' },
  suspend: { from: ['APPROUVE', 'EXPIRE', 'EN_VERIFICATION', 'SOUMIS'], to: 'SUSPENDU' },
  reactivate: { from: ['SUSPENDU'], to: 'APPROUVE' },
};

const LABEL: Record<VerificationStatus, string> = {
  BROUILLON: 'brouillon', SOUMIS: 'soumis', EN_VERIFICATION: 'en cours de vérification', COMPLEMENT_REQUIRED: 'complément requis',
  APPROUVE: 'approuvé', REFUSE: 'refusé', SUSPENDU: 'suspendu', EXPIRE: 'expiré',
};

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private settings: SettingsService,
    private notifications: NotificationsService,
    private lifecycle: LifecycleService,
    private eligibility: EligibilityService,
    private requestsSvc: RequestsService,
  ) {}

  // ───────────── ADM-001 Tableau de bord ─────────────
  async dashboard(q: DashboardQuery) {
    const from = q.from ? new Date(q.from) : new Date(new Date().setHours(0, 0, 0, 0));
    const to = q.to ? new Date(q.to) : new Date();
    const reqWhere: Prisma.ServiceRequestWhereInput = {
      createdAt: { gte: from, lte: to },
      ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}),
      ...(q.department ? { postalCode: { startsWith: q.department } } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.providerId ? { assignedProviderId: q.providerId } : {}),
    };
    const payWhere: Prisma.PaymentWhereInput = { paidAt: { gte: from, lte: to }, request: reqWhere.city || reqWhere.postalCode || reqWhere.category || reqWhere.assignedProviderId ? { ...reqWhere, createdAt: undefined, status: undefined } : undefined };
    const active: RequestStatus[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];
    const [users, providers, companies, validated, online, requestsTotal, inProgress, completed, unassigned, cancelled, byStatus, payments, commissions, refunds, byCategory] = await Promise.all([
      this.prisma.user.count({ where: { roles: { has: 'CUSTOMER' }, deletedAt: null, isGuest: false } }),
      this.prisma.providerProfile.count(),
      this.prisma.company.count(),
      this.prisma.providerProfile.count({ where: { verificationStatus: 'APPROUVE' } }),
      this.prisma.providerProfile.count({ where: { availability: { in: ['EN_LIGNE', 'OCCUPE'] } } }),
      this.prisma.serviceRequest.count({ where: reqWhere }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, createdAt: undefined, status: { in: active } } }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, status: { in: ['COMPLETED', 'PAYMENT_PENDING', 'PAID'] } } }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, OR: [{ status: { in: ['SEARCHING', 'OFFERED'] } }, { cancellationReason: 'NO_PROVIDER_AVAILABLE' }] } }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, status: 'CANCELLED' } }),
      this.prisma.serviceRequest.groupBy({ by: ['status'], where: reqWhere, _count: true }),
      this.prisma.payment.aggregate({ where: { ...payWhere, status: { in: ['SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } }, _sum: { amountCents: true, gatewayFeeCents: true }, _count: true }),
      this.prisma.commission.aggregate({ where: { createdAt: { gte: from, lte: to }, ...(q.providerId ? { providerId: q.providerId } : {}) }, _sum: { amountCents: true, reversedCents: true } }),
      this.prisma.refund.aggregate({ where: { createdAt: { gte: from, lte: to }, status: 'SUCCEEDED' }, _sum: { amountCents: true }, _count: true }),
      this.prisma.serviceRequest.groupBy({ by: ['category'], where: reqWhere, _count: true }),
    ]);
    return {
      period: { from, to },
      users, providers, companies, providersValidated: validated, providersOnline: online,
      requests: requestsTotal, missionsInProgress: inProgress, missionsCompleted: completed, unassigned, cancellations: cancelled,
      paymentsCount: payments._count, paymentsCents: payments._sum.amountCents ?? 0, gatewayFeesCents: payments._sum.gatewayFeeCents ?? 0,
      commissionsCents: (commissions._sum.amountCents ?? 0) - (commissions._sum.reversedCents ?? 0),
      refundsCount: refunds._count, refundsCents: refunds._sum.amountCents ?? 0,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      byCategory: Object.fromEntries(byCategory.map((s) => [s.category, s._count])),
    };
  }

  // ───────────── ADM-002 Professionnels ─────────────
  async providers(q: ProvidersQuery) {
    const where: Prisma.ProviderProfileWhereInput = {
      ...(q.status ? { verificationStatus: q.status } : {}),
      ...(q.q ? { OR: [{ user: { lastName: { contains: q.q, mode: 'insensitive' } } }, { user: { phone: { contains: q.q } } }, { siret: { contains: q.q } }, { company: { legalName: { contains: q.q, mode: 'insensitive' } } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.providerProfile.findMany({
        where, skip: q.skip, take: q.pageSize, orderBy: { updatedAt: 'desc' },
        include: { user: { select: { firstName: true, lastName: true, phone: true, email: true } }, company: { select: { legalName: true, verificationStatus: true } } },
      }),
      this.prisma.providerProfile.count({ where }),
    ]);
    return paged(items.map(({ ibanEncrypted, ...p }) => (void ibanEncrypted, p)), total, q);
  }

  async provider(id: string) {
    const p = await this.prisma.providerProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true, createdAt: true } },
        company: true, services: { include: { service: true } }, ownedVehicles: true, activeVehicle: true, tariffs: true, serviceAreas: true,
        documents: { include: { file: { select: { id: true, mimeType: true } } }, orderBy: { createdAt: 'desc' } },
        reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!p) throw Errors.notFound('Professionnel');
    const companyDocs = p.companyId ? await this.prisma.providerDocument.findMany({ where: { companyId: p.companyId } }) : [];
    const vehicleDocs = p.activeVehicleId ? await this.prisma.providerDocument.findMany({ where: { providerVehicleId: p.activeVehicleId } }) : [];
    const { ibanEncrypted, ...safe } = p;
    void ibanEncrypted;
    return { ...safe, companyDocuments: companyDocs, vehicleDocuments: vehicleDocs, blockers: await this.eligibility.blockers(p.id) };
  }

  async decideProvider(u: AuthUser, id: string, dto: VerificationDecisionDto) {
    const p = await this.prisma.providerProfile.findUnique({ where: { id }, include: { documents: true } });
    if (!p) throw Errors.notFound('Professionnel');
    const t = TRANSITIONS[dto.action];
    if (!t.from.includes(p.verificationStatus)) throw Errors.conflict('INVALID_VERIFICATION_TRANSITION', `Action impossible au statut ${p.verificationStatus}`);
    if ((dto.action === 'reject' || dto.action === 'request_complement' || dto.action === 'suspend') && !dto.reason) throw Errors.invalid('REASON_REQUIRED', 'Motif obligatoire');
    if (dto.action === 'approve' || dto.action === 'reactivate') {
      const docs = await this.eligibility.docsFor([p]);
      const missing = missingDocuments({ ...p, activeVehicleId: null }, docs);
      if (missing.length) throw Errors.invalid('DOCUMENTS_NOT_VALIDATED', 'Documents obligatoires non validés', { missing });
    }
    await this.prisma.providerProfile.update({
      where: { id },
      data: {
        verificationStatus: t.to, rejectionReason: dto.reason ?? null,
        ...(t.to === 'APPROUVE' ? { approvedAt: new Date() } : {}),
        ...(t.to === 'SUSPENDU' || t.to === 'REFUSE' ? { availability: p.availability === 'OCCUPE' ? 'OCCUPE' : 'HORS_LIGNE' } : {}),
      },
    });
    await this.audit.log(u, `provider.${dto.action}`, 'provider', id, { before: { status: p.verificationStatus }, after: { status: t.to, reason: dto.reason } });
    await this.notifications.notify(p.userId, 'PROVIDER_VERIFICATION', 'Votre dossier professionnel', `Statut de votre dossier : ${LABEL[t.to]}.${dto.reason ? ` Motif : ${dto.reason}` : ''}`, { status: t.to });
    return { status: t.to };
  }

  async companies(q: ProvidersQuery) {
    const where: Prisma.CompanyWhereInput = { ...(q.status ? { verificationStatus: q.status } : {}), ...(q.q ? { OR: [{ legalName: { contains: q.q, mode: 'insensitive' } }, { siret: { contains: q.q } }] } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.company.findMany({ where, skip: q.skip, take: q.pageSize, orderBy: { updatedAt: 'desc' }, include: { _count: { select: { members: true, vehicles: true } } } }),
      this.prisma.company.count({ where }),
    ]);
    return paged(items.map(({ ibanEncrypted, ...c }) => (void ibanEncrypted, c)), total, q);
  }

  async company(id: string) {
    const c = await this.prisma.company.findUnique({
      where: { id },
      include: { members: { include: { user: { select: { firstName: true, lastName: true, phone: true } } } }, providers: true, vehicles: { include: { documents: true } }, documents: { include: { file: { select: { id: true, mimeType: true } } } }, tariffs: true, serviceAreas: true },
    });
    if (!c) throw Errors.notFound('Entreprise');
    const { ibanEncrypted, ...safe } = c;
    void ibanEncrypted;
    return safe;
  }

  async decideCompany(u: AuthUser, id: string, dto: VerificationDecisionDto) {
    const c = await this.prisma.company.findUnique({ where: { id }, include: { documents: true, members: { where: { role: 'OWNER' } } } });
    if (!c) throw Errors.notFound('Entreprise');
    const t = TRANSITIONS[dto.action];
    if (!t.from.includes(c.verificationStatus)) throw Errors.conflict('INVALID_VERIFICATION_TRANSITION', `Action impossible au statut ${c.verificationStatus}`);
    if (dto.action === 'approve') {
      const valid = (type: string) => c.documents.some((d) => d.type === type && d.status === 'VALID' && (!d.expiresAt || d.expiresAt > new Date()));
      const missing = ['KBIS', 'INSURANCE_RC_PRO'].filter((x) => !valid(x));
      if (missing.length) throw Errors.invalid('DOCUMENTS_NOT_VALIDATED', 'Documents obligatoires non validés', { missing });
    }
    await this.prisma.company.update({ where: { id }, data: { verificationStatus: t.to, rejectionReason: dto.reason ?? null, ...(t.to === 'APPROUVE' ? { approvedAt: new Date() } : {}) } });
    if (t.to === 'SUSPENDU') await this.prisma.providerProfile.updateMany({ where: { companyId: id, availability: 'EN_LIGNE' }, data: { availability: 'HORS_LIGNE' } });
    await this.audit.log(u, `company.${dto.action}`, 'company', id, { before: { status: c.verificationStatus }, after: { status: t.to, reason: dto.reason } });
    for (const m of c.members) await this.notifications.notify(m.userId, 'COMPANY_VERIFICATION', 'Dossier entreprise', `Statut : ${LABEL[t.to]}.${dto.reason ? ` Motif : ${dto.reason}` : ''}`, { status: t.to });
    return { status: t.to };
  }

  async reviewDocument(u: AuthUser, id: string, dto: DocumentReviewDto) {
    const d = await this.prisma.providerDocument.findUnique({ where: { id } });
    if (!d) throw Errors.notFound('Document');
    if (dto.status === 'REJECTED' && !dto.rejectionReason) throw Errors.invalid('REASON_REQUIRED', 'Motif de refus obligatoire');
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : d.expiresAt;
    if (dto.status === 'VALID' && expiresAt && expiresAt <= new Date()) throw Errors.invalid('DOCUMENT_EXPIRED', 'Document expiré');
    const updated = await this.prisma.providerDocument.update({ where: { id }, data: { status: dto.status, expiresAt, rejectionReason: dto.rejectionReason ?? null, reviewedById: u.id, reviewedAt: new Date() } });
    // Un profil passé EXPIRE redevient APPROUVE dès que ses documents de base sont de nouveau valides
    if (dto.status === 'VALID' && d.providerId) {
      const p = await this.prisma.providerProfile.findUniqueOrThrow({ where: { id: d.providerId } });
      if (p.verificationStatus === 'EXPIRE' && !missingDocuments({ ...p, activeVehicleId: null }, await this.eligibility.docsFor([p])).length) {
        await this.prisma.providerProfile.update({ where: { id: p.id }, data: { verificationStatus: 'APPROUVE' } });
      }
    }
    await this.audit.log(u, 'document.review', 'provider_document', id, { before: { status: d.status }, after: { status: dto.status, expiresAt, reason: dto.rejectionReason } });
    return updated;
  }

  // ───────────── ADM-003 Demandes ─────────────
  async requests(q: RequestsQuery, activeOnly = false) {
    const where: Prisma.ServiceRequestWhereInput = {
      ...(q.status ? { status: q.status } : activeOnly ? { status: { in: ['SEARCHING', 'OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'] } } : {}),
      ...(q.unassigned === 'true' ? { assignedProviderId: null, status: { in: ['PENDING', 'SEARCHING', 'OFFERED'] } } : {}),
      ...(q.q ? { OR: [{ reference: { contains: q.q, mode: 'insensitive' } }, { city: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.serviceRequest.findMany({
        where, skip: q.skip, take: q.pageSize, orderBy: { createdAt: 'desc' },
        select: {
          id: true, reference: true, status: true, category: true, lat: true, lng: true, city: true, postalCode: true, createdAt: true, assignedProviderId: true, searchRound: true, cancellationReason: true,
          service: { select: { name: true, code: true } }, customer: { select: { firstName: true, lastName: true } }, _count: { select: { offers: true } },
        },
      }),
      this.prisma.serviceRequest.count({ where }),
    ]);
    return paged(items, total, q);
  }

  async request(id: string) {
    const r = await this.prisma.serviceRequest.findUnique({
      where: { id },
      include: {
        service: true, vehicle: true, customer: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
        offers: { include: { provider: { select: { id: true, user: { select: { firstName: true, lastName: true } } } } }, orderBy: { createdAt: 'asc' } },
        intervention: true, events: { orderBy: { createdAt: 'asc' } }, quotes: { include: { items: true }, orderBy: { version: 'asc' } },
        payments: { include: { refunds: true } }, messages: { orderBy: { createdAt: 'asc' } }, tickets: true, invoices: true, review: true, commission: true,
      },
    });
    if (!r) throw Errors.notFound('Demande');
    return r;
  }

  async cancelRequest(u: AuthUser, id: string, reason: string) {
    const res = await this.requestsSvc.cancel(u, id, { reason });
    await this.audit.log(u, 'request.admin_cancel', 'service_request', id, { after: { reason } });
    return res;
  }

  /** Intervention administrative sur le statut (échec, litige, résolution) — tracée (ADM-003). */
  async forceStatus(u: AuthUser, id: string, status: RequestStatus, reason: string) {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!r) throw Errors.notFound('Demande');
    await this.lifecycle.inTx(async (tx, after) => {
      await this.lifecycle.transition(tx, after, id, status, { type: 'ADMIN', userId: u.id }, { type: `admin.status_${status.toLowerCase()}`, payload: { reason }, data: status === 'FAILED' ? { failureReason: reason } : {} });
      if ((status === 'FAILED' || status === 'CANCELLED') && r.assignedProviderId) {
        await tx.providerProfile.updateMany({ where: { id: r.assignedProviderId, availability: 'OCCUPE' }, data: { availability: 'EN_LIGNE' } });
      }
    });
    await this.audit.log(u, 'request.force_status', 'service_request', id, { before: { status: r.status }, after: { status, reason } });
    return { status };
  }

  // ───────────── ADM-004 Prestations & tarifs ─────────────
  services() {
    return this.prisma.service.findMany({ orderBy: { sortOrder: 'asc' } });
  }
  async createService(u: AuthUser, dto: ServiceDto) {
    const s = await this.prisma.service.create({ data: dto });
    await this.audit.log(u, 'service.create', 'service', s.id, { after: dto });
    return s;
  }
  async updateService(u: AuthUser, id: string, dto: Partial<ServiceDto>) {
    const before = await this.prisma.service.findUnique({ where: { id } });
    if (!before) throw Errors.notFound('Prestation');
    const s = await this.prisma.service.update({ where: { id }, data: dto });
    await this.audit.log(u, 'service.update', 'service', id, { before, after: dto });
    return s;
  }

  pricingRules() {
    return this.prisma.pricingRule.findMany({ include: { service: { select: { code: true, name: true } }, zone: true }, orderBy: [{ serviceId: 'asc' }, { effectiveFrom: 'desc' }] });
  }
  async createPricingRule(u: AuthUser, dto: PricingRuleDto) {
    const r = await this.prisma.pricingRule.create({ data: { ...dto, effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date() } });
    await this.audit.log(u, 'pricing_rule.create', 'pricing_rule', r.id, { after: dto });
    return r;
  }
  async updatePricingRule(u: AuthUser, id: string, dto: Partial<PricingRuleDto>) {
    const before = await this.prisma.pricingRule.findUnique({ where: { id } });
    if (!before) throw Errors.notFound('Règle');
    const r = await this.prisma.pricingRule.update({ where: { id }, data: { ...dto, effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : undefined } });
    await this.audit.log(u, 'pricing_rule.update', 'pricing_rule', id, { before, after: dto });
    return r;
  }
  zones() {
    return this.prisma.pricingZone.findMany();
  }
  async createZone(u: AuthUser, dto: ZoneDto) {
    const z = await this.prisma.pricingZone.create({ data: dto });
    await this.audit.log(u, 'zone.create', 'pricing_zone', z.id, { after: dto });
    return z;
  }

  // ───────────── ADM-005 Commissions ─────────────
  commissionRules() {
    return this.prisma.commissionRule.findMany({ orderBy: [{ scope: 'asc' }, { effectiveFrom: 'desc' }] });
  }

  /**
   * Nouvelle règle : la règle en vigueur de même portée est close à la date d'effet de la nouvelle.
   * Les commissions déjà calculées ne sont jamais recalculées (taux figé à la transaction).
   */
  async createCommissionRule(u: AuthUser, dto: CommissionRuleDto) {
    const effectiveFrom = new Date(dto.effectiveFrom);
    if (effectiveFrom < new Date(Date.now() - 60_000)) throw Errors.invalid('NO_RETROACTIVE_RULE', 'La date d’effet ne peut pas être dans le passé');
    if (dto.scope === 'PROVIDER' && !dto.providerId) throw Errors.invalid('TARGET_REQUIRED', 'providerId requis');
    if (dto.scope === 'COMPANY' && !dto.companyId) throw Errors.invalid('TARGET_REQUIRED', 'companyId requis');
    if (dto.scope === 'CATEGORY' && !dto.serviceId) throw Errors.invalid('TARGET_REQUIRED', 'serviceId requis');
    const rule = await this.prisma.$transaction(async (tx) => {
      await tx.commissionRule.updateMany({
        where: { scope: dto.scope, providerId: dto.providerId ?? null, companyId: dto.companyId ?? null, serviceId: dto.serviceId ?? null, effectiveTo: null, effectiveFrom: { lt: effectiveFrom } },
        data: { effectiveTo: effectiveFrom },
      });
      return tx.commissionRule.create({ data: { ...dto, conditions: dto.conditions as Prisma.InputJsonValue, effectiveFrom, createdById: u.id } });
    });
    await this.audit.log(u, 'commission_rule.create', 'commission_rule', rule.id, { after: dto });
    return rule;
  }

  async endCommissionRule(u: AuthUser, id: string, effectiveTo: string) {
    const r = await this.prisma.commissionRule.findUnique({ where: { id } });
    if (!r) throw Errors.notFound('Règle');
    const end = new Date(effectiveTo);
    if (end < new Date()) throw Errors.invalid('NO_RETROACTIVE_RULE', 'Pas de modification rétroactive');
    const updated = await this.prisma.commissionRule.update({ where: { id }, data: { effectiveTo: end } });
    await this.audit.log(u, 'commission_rule.end', 'commission_rule', id, { before: r, after: { effectiveTo: end } });
    return updated;
  }

  // ───────────── ADM-006 Finances ─────────────
  async payments(q: FinanceQuery) {
    const where: Prisma.PaymentWhereInput = q.status ? { status: q.status as never } : {};
    const [items, total] = await Promise.all([
      this.prisma.payment.findMany({ where, skip: q.skip, take: q.pageSize, orderBy: { createdAt: 'desc' }, include: { request: { select: { reference: true } }, refunds: true, commission: true } }),
      this.prisma.payment.count({ where }),
    ]);
    return paged(items, total, q);
  }
  async refunds(q: FinanceQuery) {
    const [items, total] = await Promise.all([this.prisma.refund.findMany({ skip: q.skip, take: q.pageSize, orderBy: { createdAt: 'desc' }, include: { payment: { select: { requestId: true, amountCents: true } } } }), this.prisma.refund.count()]);
    return paged(items, total, q);
  }
  async payouts(q: FinanceQuery) {
    const where: Prisma.PayoutWhereInput = q.status ? { status: q.status as never } : {};
    const [items, total] = await Promise.all([this.prisma.payout.findMany({ where, skip: q.skip, take: q.pageSize, orderBy: { createdAt: 'desc' } }), this.prisma.payout.count({ where })]);
    return paged(items, total, q);
  }
  async commissions(q: FinanceQuery) {
    const [items, total] = await Promise.all([this.prisma.commission.findMany({ skip: q.skip, take: q.pageSize, orderBy: { createdAt: 'desc' }, include: { request: { select: { reference: true } } } }), this.prisma.commission.count()]);
    return paged(items, total, q);
  }
  /** Rapprochement : encaissé = reversé + prélevé plateforme (± remboursements) (REG-040). */
  async reconciliation(from?: string, to?: string) {
    const range = { gte: from ? new Date(from) : new Date(Date.now() - 30 * 86_400_000), lte: to ? new Date(to) : new Date() };
    const payments = await this.prisma.payment.findMany({ where: { paidAt: range, status: { in: ['SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } }, include: { payouts: true, refunds: true } });
    const rows = payments.map((p) => {
      const payouts = p.payouts.reduce((s, x) => s + x.amountCents, 0);
      const refunded = p.refunds.filter((r) => r.status === 'SUCCEEDED').reduce((s, x) => s + x.amountCents, 0);
      const platform = p.amountCents - refunded - payouts;
      return { paymentId: p.id, amountCents: p.amountCents, refundedCents: refunded, payoutsCents: payouts, platformNetCents: platform, gatewayFeeCents: p.gatewayFeeCents ?? 0, applicationFeeCents: p.applicationFeeCents };
    });
    const anomalies = rows.filter((r) => r.platformNetCents < 0);
    return { period: range, count: rows.length, totals: rows.reduce((a, r) => ({ collected: a.collected + r.amountCents, refunded: a.refunded + r.refundedCents, payouts: a.payouts + r.payoutsCents, platformNet: a.platformNet + r.platformNetCents, gatewayFees: a.gatewayFees + r.gatewayFeeCents }), { collected: 0, refunded: 0, payouts: 0, platformNet: 0, gatewayFees: 0 }), anomalies };
  }
  webhookEvents() {
    return this.prisma.paymentWebhookEvent.findMany({ where: { OR: [{ processedAt: null }, { error: { not: null } }] }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  // ───────────── ADM-008 Paramètres ─────────────
  settingsAll() {
    return this.settings.all();
  }
  async updateSettings(u: AuthUser, values: Record<string, unknown>) {
    for (const [k, v] of Object.entries(values)) {
      if (!(k in DEFAULT_SETTINGS)) throw Errors.invalid('SETTING_UNKNOWN', `Paramètre inconnu : ${k}`);
      const def = DEFAULT_SETTINGS[k as SettingKey];
      if (typeof def !== typeof v || Array.isArray(def) !== Array.isArray(v)) throw Errors.invalid('SETTING_TYPE', `Type invalide pour ${k}`);
    }
    const before = await this.settings.all();
    for (const [k, v] of Object.entries(values)) await this.settings.set(k as SettingKey, v, u.id);
    await this.audit.log(u, 'settings.update', 'settings', null, { before: Object.fromEntries(Object.keys(values).map((k) => [k, before[k]])), after: values });
    return this.settings.all();
  }

  async auditLogs(q: AuditQuery) {
    const where: Prisma.AuditLogWhereInput = { ...(q.entityType ? { entityType: q.entityType } : {}), ...(q.entityId ? { entityId: q.entityId } : {}), ...(q.actorId ? { actorId: q.actorId } : {}) };
    const [items, total] = await Promise.all([this.prisma.auditLog.findMany({ where, skip: q.skip, take: q.pageSize, orderBy: { createdAt: 'desc' } }), this.prisma.auditLog.count({ where })]);
    return paged(items, total, q);
  }

  async users(q: ProvidersQuery) {
    const where: Prisma.UserWhereInput = q.q ? { OR: [{ lastName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] } : {};
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({ where, skip: q.skip, take: q.pageSize, orderBy: { createdAt: 'desc' }, select: { id: true, firstName: true, lastName: true, email: true, phone: true, roles: true, isGuest: true, deletedAt: true, lockedUntil: true, createdAt: true, mfaEnabled: true } }),
      this.prisma.user.count({ where }),
    ]);
    return paged(items, total, q);
  }

  async setStaffRole(u: AuthUser, userId: string, role: 'ADMIN' | 'SUPPORT', grant: boolean) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw Errors.notFound('Utilisateur');
    if (target.id === u.id && !grant) throw Errors.invalid('SELF_DEMOTION', 'Impossible de retirer ses propres droits');
    const roles = grant ? [...new Set([...target.roles, role])] : target.roles.filter((r) => r !== role);
    await this.prisma.user.update({ where: { id: userId }, data: { roles } });
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log(u, grant ? 'staff.grant' : 'staff.revoke', 'user', userId, { before: { roles: target.roles }, after: { roles } });
    return { roles };
  }
}
