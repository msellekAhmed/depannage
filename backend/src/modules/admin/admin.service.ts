import { Injectable } from '@nestjs/common';
import { langFor } from '../../common/i18n/lang';
import { MailService } from '../auth/mail.service';
import { Prisma, RequestStatus, VerificationStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { CountriesService } from '../geo/countries.service';
import { CountryDto } from './admin.dto';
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
  AuditQuery, DashboardQuery, DocumentReviewDto, PricingRuleDto, ProvidersQuery, RequestsQuery, ServiceDto, VerificationDecisionDto, ZoneDto,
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

/** Statistiques des prix pratiqués (aucun flux financier ne transite par la plateforme). */
function cashStats(rows: Array<{ finalPriceCents: number | null; request: { recommendedPriceCents: number | null } }>) {
  const amounts = rows.map((r) => r.finalPriceCents ?? 0);
  const total = amounts.reduce((a, b) => a + b, 0);
  const withRef = rows.filter((r) => r.request.recommendedPriceCents);
  const ratio = withRef.length ? withRef.reduce((a, r) => a + r.finalPriceCents! / r.request.recommendedPriceCents!, 0) / withRef.length : null;
  return {
    completedWithPriceCount: rows.length,
    declaredCashCents: total,
    averagePriceCents: rows.length ? Math.round(total / rows.length) : 0,
    /** Écart moyen prix pratiqué / prix recommandé, en points de base (+1000 = +10 %) */
    averageGapToRecommendedBps: ratio == null ? null : Math.round((ratio - 1) * 10_000),
  };
}

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private countriesSvc: CountriesService,
    private settings: SettingsService,
    private notifications: NotificationsService,
    private lifecycle: LifecycleService,
    private eligibility: EligibilityService,
    private requestsSvc: RequestsService,
    private mail: MailService,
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
    const active: RequestStatus[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];
    const [users, providers, companies, validated, online, requestsTotal, inProgress, completed, unassigned, cancelled, byStatus, finished, byCategory] = await Promise.all([
      this.prisma.user.count({ where: { roles: { has: 'CUSTOMER' }, deletedAt: null, isGuest: false } }),
      this.prisma.providerProfile.count(),
      this.prisma.company.count(),
      this.prisma.providerProfile.count({ where: { verificationStatus: 'APPROUVE' } }),
      this.prisma.providerProfile.count({ where: { availability: { in: ['EN_LIGNE', 'OCCUPE'] } } }),
      this.prisma.serviceRequest.count({ where: reqWhere }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, createdAt: undefined, status: { in: active } } }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, status: 'COMPLETED' } }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, OR: [{ status: { in: ['SEARCHING', 'OFFERED'] } }, { cancellationReason: 'NO_PROVIDER_AVAILABLE' }] } }),
      this.prisma.serviceRequest.count({ where: { ...reqWhere, status: 'CANCELLED' } }),
      this.prisma.serviceRequest.groupBy({ by: ['status'], where: reqWhere, _count: true }),
      // Montants réglés en espèces aux professionnels (déclarés à la clôture) et écart au prix recommandé
      this.prisma.intervention.findMany({
        where: { completedAt: { gte: from, lte: to }, finalPriceCents: { not: null }, request: { ...reqWhere, createdAt: undefined, status: 'COMPLETED' } },
        select: { finalPriceCents: true, request: { select: { recommendedPriceCents: true } } },
        take: 10_000,
      }),
      this.prisma.serviceRequest.groupBy({ by: ['category'], where: reqWhere, _count: true }),
    ]);
    return {
      period: { from, to },
      users, providers, companies, providersValidated: validated, providersOnline: online,
      requests: requestsTotal, missionsInProgress: inProgress, missionsCompleted: completed, unassigned, cancellations: cancelled,
      ...cashStats(finished),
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
    return paged(items, total, q);
  }

  async provider(id: string) {
    const p = await this.prisma.providerProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true, createdAt: true } },
        company: true, services: { include: { service: true } }, ownedVehicles: true, activeVehicle: true, serviceAreas: true,
        documents: { include: { file: { select: { id: true, mimeType: true } } }, orderBy: { createdAt: 'desc' } },
        reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!p) throw Errors.notFound('Professionnel');
    const companyDocs = p.companyId ? await this.prisma.providerDocument.findMany({ where: { companyId: p.companyId } }) : [];
    const vehicleDocs = p.activeVehicleId ? await this.prisma.providerDocument.findMany({ where: { providerVehicleId: p.activeVehicleId } }) : [];
    return {
      ...p, companyDocuments: companyDocs, vehicleDocuments: vehicleDocs, blockers: await this.eligibility.blockers(p.id),
      documentsRequired: await this.eligibility.documentsRequired(),
      missingDocuments: await this.eligibility.missingBaseDocuments(p.id),
      serviceDocumentGaps: await this.eligibility.serviceDocumentGaps(p.id),
    };
  }

  async decideProvider(u: AuthUser, id: string, dto: VerificationDecisionDto) {
    const p = await this.prisma.providerProfile.findUnique({ where: { id }, include: { documents: true } });
    if (!p) throw Errors.notFound('Professionnel');
    const t = TRANSITIONS[dto.action];
    if (!t.from.includes(p.verificationStatus)) throw Errors.conflict('INVALID_VERIFICATION_TRANSITION', `Action impossible au statut ${p.verificationStatus}`);
    if ((dto.action === 'reject' || dto.action === 'request_complement' || dto.action === 'suspend') && !dto.reason) throw Errors.invalid('REASON_REQUIRED', 'Motif obligatoire');
    if ((dto.action === 'approve' || dto.action === 'reactivate') && (await this.eligibility.documentsRequired())) {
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
    if (t.to === 'APPROUVE') await this.announce([p.userId], dto.action === 'reactivate' ? 'reactivated' : 'provider');
    else await this.notifications.notify(p.userId, 'PROVIDER_VERIFICATION', 'Votre dossier professionnel', `Statut de votre dossier : ${LABEL[t.to]}.${dto.reason ? ` Motif : ${dto.reason}` : ''}`, { status: t.to });
    return { status: t.to };
  }

  async companies(q: ProvidersQuery) {
    const where: Prisma.CompanyWhereInput = { ...(q.status ? { verificationStatus: q.status } : {}), ...(q.q ? { OR: [{ legalName: { contains: q.q, mode: 'insensitive' } }, { siret: { contains: q.q } }] } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.company.findMany({ where, skip: q.skip, take: q.pageSize, orderBy: { updatedAt: 'desc' }, include: { _count: { select: { members: true, vehicles: true } } } }),
      this.prisma.company.count({ where }),
    ]);
    return paged(items, total, q);
  }

  async company(id: string) {
    const c = await this.prisma.company.findUnique({
      where: { id },
      include: { members: { include: { user: { select: { firstName: true, lastName: true, phone: true } } } }, providers: true, vehicles: { include: { documents: true } }, documents: { include: { file: { select: { id: true, mimeType: true } } } }, serviceAreas: true },
    });
    if (!c) throw Errors.notFound('Entreprise');
    return c;
  }

  async decideCompany(u: AuthUser, id: string, dto: VerificationDecisionDto) {
    const c = await this.prisma.company.findUnique({ where: { id }, include: { documents: true, members: { where: { role: 'OWNER' } } } });
    if (!c) throw Errors.notFound('Entreprise');
    const t = TRANSITIONS[dto.action];
    if (!t.from.includes(c.verificationStatus)) throw Errors.conflict('INVALID_VERIFICATION_TRANSITION', `Action impossible au statut ${c.verificationStatus}`);
    if (dto.action === 'approve' && (await this.eligibility.documentsRequired())) {
      const valid = (type: string) => c.documents.some((d) => d.type === type && d.status === 'VALID' && (!d.expiresAt || d.expiresAt > new Date()));
      const missing = ['KBIS', 'INSURANCE_RC_PRO'].filter((x) => !valid(x));
      if (missing.length) throw Errors.invalid('DOCUMENTS_NOT_VALIDATED', 'Documents obligatoires non validés', { missing });
    }
    await this.prisma.company.update({ where: { id }, data: { verificationStatus: t.to, rejectionReason: dto.reason ?? null, ...(t.to === 'APPROUVE' ? { approvedAt: new Date() } : {}) } });
    if (t.to === 'SUSPENDU') await this.prisma.providerProfile.updateMany({ where: { companyId: id, availability: 'EN_LIGNE' }, data: { availability: 'HORS_LIGNE' } });
    // Inscription facilitée : les collaborateurs autorisés suivent la validation de l'entreprise
    let approvedMembers: string[] = [];
    if (t.to === 'APPROUVE' && !(await this.eligibility.documentsRequired())) {
      approvedMembers = (await this.prisma.providerProfile.findMany({ where: { companyId: id, authorizedByCompany: true, verificationStatus: { in: ['BROUILLON', 'SOUMIS', 'EN_VERIFICATION'] } }, select: { userId: true } })).map((x) => x.userId);
      await this.prisma.providerProfile.updateMany({ where: { companyId: id, authorizedByCompany: true, verificationStatus: { in: ['BROUILLON', 'SOUMIS', 'EN_VERIFICATION'] } }, data: { verificationStatus: 'APPROUVE', approvedAt: new Date() } });
    }
    await this.audit.log(u, `company.${dto.action}`, 'company', id, { before: { status: c.verificationStatus }, after: { status: t.to, reason: dto.reason } });
    const owners = c.members.map((m) => m.userId);
    if (t.to === 'APPROUVE') {
      await this.announce(owners, 'company', c.tradeName ?? c.legalName);
      // Les dépanneurs validés avec l'entreprise sont prévenus eux aussi (le responsable l'est déjà ci-dessus)
      await this.announce(approvedMembers.filter((x) => !owners.includes(x)), 'provider');
    } else for (const m of owners) await this.notifications.notify(m, 'COMPANY_VERIFICATION', 'Dossier entreprise', `Statut : ${LABEL[t.to]}.${dto.reason ? ` Motif : ${dto.reason}` : ''}`, { status: t.to });
    return { status: t.to };
  }

  /**
   * Compte validé : notification (téléphone, même application fermée) et e-mail, dans la langue du pays de
   * l'utilisateur. L'envoi de l'e-mail ne doit jamais faire échouer la validation.
   */
  private async announce(userIds: string[], kind: 'provider' | 'company' | 'reactivated', company?: string) {
    const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, email: true, countryCode: true } });
    for (const u of users) {
      const m = APPROVAL[kind][langFor(u.countryCode)](u.firstName, company ?? '');
      await this.notifications.notify(u.id, kind === 'company' ? 'COMPANY_VERIFICATION' : 'PROVIDER_VERIFICATION', m.title, m.body, { status: 'APPROUVE' });
      if (u.email) {
        await this.mail.send(u.email, m.title, `${m.body}\n\n${m.mail}`, MailService.html(`${m.body}\n\n${m.mail}`, '')).catch(() => undefined);
      }
    }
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
        await this.announce([p.userId], 'reactivated');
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
        messages: { orderBy: { createdAt: 'asc' } }, tickets: true, review: true,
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

  async countries() {
    return this.prisma.country.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async saveCountry(u: AuthUser, rawCode: string, dto: CountryDto) {
    const code = rawCode.toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) throw Errors.invalid('COUNTRY_INVALID', 'Code pays invalide (2 lettres)');
    if (code === 'FR' && dto.active === false) throw Errors.invalid('COUNTRY_REQUIRED', 'La France ne peut pas être désactivée');
    const before = await this.prisma.country.findUnique({ where: { code } });
    if (!before && (!dto.name || !dto.phonePrefix || !dto.currency)) throw Errors.invalid('COUNTRY_INCOMPLETE', 'Nom, indicatif et devise obligatoires');
    const c = before
      ? await this.prisma.country.update({ where: { code }, data: dto })
      : await this.prisma.country.create({ data: { code, name: dto.name!, phonePrefix: dto.phonePrefix!, currency: dto.currency!, ...dto } });
    this.countriesSvc.invalidate();
    await this.audit.log(u, 'country.saved', 'country', code, { before, after: dto });
    return c;
  }
}

type Msg = { title: string; body: string; mail: string };
/** Messages de validation (notification et e-mail), français ou anglais selon le pays de l'utilisateur. */
const APPROVAL: Record<'provider' | 'company' | 'reactivated', Record<'fr' | 'en' | 'ar', (firstName: string, company: string) => Msg>> = {
  provider: {
    fr: (n) => ({ title: 'Votre compte dépanneur est validé ✅', body: `Bonne nouvelle ${n} ! Votre dossier est approuvé : ouvrez Towzly et passez en ligne pour recevoir les demandes de dépannage autour de vous.`, mail: 'Vous fixez librement votre prix à chaque mission et le client vous règle sur place. Bonne route avec Towzly !' }),
    en: (n) => ({ title: 'Your roadside technician account is approved ✅', body: `Good news ${n}! Your profile is approved: open Towzly and go online to receive assistance requests near you.`, mail: 'You set your own price for each job and the customer pays you on the spot. Welcome to Towzly!' }),
    ar: (n) => ({ title: 'تمت المصادقة على حسابك كمُصلِح ✅', body: `خبر سار يا ${n}! تمت الموافقة على ملفك: افتح Towzly وكن متصلاً لتلقي طلبات المساعدة من حولك.`, mail: 'تحدد سعرك بحرية في كل مهمة ويدفع لك الزبون في عين المكان. مرحباً بك في Towzly!' }),
  },
  company: {
    fr: (n, c) => ({ title: 'Votre entreprise est validée ✅', body: `Bonne nouvelle ${n} ! ${c} est approuvée sur Towzly. Vos dépanneurs autorisés peuvent passer en ligne depuis l’application et recevoir des missions.`, mail: 'Gérez votre équipe, vos véhicules et vos zones depuis l’application ou le site, rubrique « Mon entreprise ».' }),
    en: (n, c) => ({ title: 'Your company is approved ✅', body: `Good news ${n}! ${c} is approved on Towzly. Your authorised technicians can go online in the app and receive jobs.`, mail: 'Manage your team, vehicles and service areas in the app or on the website, under “My company”.' }),
    ar: (n, c) => ({ title: 'تمت المصادقة على شركتك ✅', body: `خبر سار يا ${n}! تمت الموافقة على ${c} في Towzly. يمكن لمُصلِحيك المرخّص لهم أن يصبحوا متصلين من التطبيق ويتلقوا المهام.`, mail: 'أدِر فريقك ومركباتك ومناطق تدخّلك من التطبيق أو من الموقع، في قسم « شركتي ».' }),
  },
  reactivated: {
    fr: (n) => ({ title: 'Votre compte est de nouveau actif ✅', body: `${n}, votre compte dépanneur est de nouveau actif : vous pouvez passer en ligne et recevoir des missions.`, mail: 'Pensez à tenir vos justificatifs à jour dans « Mon dossier professionnel ».' }),
    en: (n) => ({ title: 'Your account is active again ✅', body: `${n}, your technician account is active again: you can go online and receive jobs.`, mail: 'Remember to keep your documents up to date in “My professional profile”.' }),
    ar: (n) => ({ title: 'حسابك نشط من جديد ✅', body: `${n}، حسابك كمُصلِح نشط من جديد: يمكنك أن تصبح متصلاً وتتلقى المهام.`, mail: 'لا تنسَ تحديث وثائقك في « ملفي المهني ».' }),
  },
};
