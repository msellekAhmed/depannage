import { Injectable } from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AppConfig } from '../../config/app-config';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { CryptoService } from '../../common/crypto/crypto.service';
import { FilesService } from '../../common/files/files.service';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { OtpService } from '../auth/otp.service';
import { PaymentGateway } from '../payments/gateway';
import { BASE_REQUIRED_DOCS, EligibilityService, isDocValid } from './eligibility.service';
import { AvailabilityDto, ProviderVehicleDto, RegisterProviderDto, ServiceAreaDto, TariffDto, UpdateProviderDto, UploadDocumentDto } from './providers.dto';

@Injectable()
export class ProvidersService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private otp: OtpService,
    private crypto: CryptoService,
    private files: FilesService,
    private eligibility: EligibilityService,
    private audit: AuditService,
    private cfg: AppConfig,
  ) {}

  /** Inscription professionnelle (DEP-001, parcours C et D). */
  async register(dto: RegisterProviderDto, current?: AuthUser) {
    if (dto.accountType === 'COMPANY' && !dto.company) throw Errors.invalid('COMPANY_REQUIRED', 'Informations entreprise obligatoires');
    if (dto.accountType === 'COMPANY' && (await this.prisma.company.findUnique({ where: { siret: dto.company!.siret } }))) {
      throw Errors.conflict('SIRET_TAKEN', 'Une entreprise est déjà inscrite avec ce SIRET');
    }
    let userId = current?.id;
    let otpInfo: Record<string, unknown> = {};
    if (!userId) {
      if (!dto.account) throw Errors.invalid('ACCOUNT_REQUIRED', 'Informations de compte obligatoires');
      const phone = this.auth.phone(dto.account.phone);
      const email = dto.account.email.toLowerCase();
      if (await this.prisma.user.findFirst({ where: { OR: [{ phone }, { email }] } })) throw Errors.conflict('ACCOUNT_EXISTS', 'Un compte existe déjà : connectez-vous pour ajouter un profil professionnel');
      const now = new Date();
      const u = await this.prisma.user.create({
        data: {
          firstName: dto.account.firstName, lastName: dto.account.lastName, phone, email, roles: [],
          passwordHash: await bcrypt.hash(dto.account.password, 12), termsAcceptedAt: now, privacyAcceptedAt: now,
        },
      });
      userId = u.id;
      otpInfo = { otpSent: true, ...(await this.otp.send(phone, 'verify')) };
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { providerProfile: true } });
    if (user.providerProfile) throw Errors.conflict('ALREADY_PROVIDER', 'Profil professionnel déjà existant');

    const result = await this.prisma.$transaction(async (tx) => {
      const roles = new Set(user.roles);
      if (dto.accountType === 'INDEPENDENT') {
        roles.add('PROVIDER');
        await tx.user.update({ where: { id: user.id }, data: { roles: [...roles] } });
        const p = await tx.providerProfile.create({ data: { userId: user.id, kind: 'INDEPENDENT', siret: dto.siret, legalStatus: dto.legalStatus, address: dto.address } });
        return { providerId: p.id };
      }
      const c = dto.company!;
      roles.add('COMPANY_ADMIN');
      if (dto.ownerIsTechnician) roles.add('PROVIDER');
      await tx.user.update({ where: { id: user.id }, data: { roles: [...roles] } });
      const company = await tx.company.create({ data: { ...c, members: { create: { userId: user.id, role: 'OWNER' } } } });
      let providerId: string | undefined;
      if (dto.ownerIsTechnician) {
        const p = await tx.providerProfile.create({ data: { userId: user.id, kind: 'COMPANY_MEMBER', companyId: company.id, authorizedByCompany: true } });
        providerId = p.id;
      }
      return { companyId: company.id, providerId };
    });
    return { userId, ...result, ...otpInfo };
  }

  private async profileOf(u: AuthUser) {
    const p = await this.prisma.providerProfile.findUnique({ where: { userId: u.id } });
    if (!p) throw Errors.forbidden('Profil professionnel requis');
    return p;
  }

  async me(u: AuthUser) {
    const p = await this.prisma.providerProfile.findUnique({
      where: { userId: u.id },
      include: {
        user: { select: { firstName: true, lastName: true, phone: true, email: true } },
        company: { select: { id: true, legalName: true, verificationStatus: true } },
        services: { include: { service: true } },
        ownedVehicles: true,
        activeVehicle: true,
        documents: { orderBy: { createdAt: 'desc' } },
        tariffs: true,
        serviceAreas: true,
      },
    });
    if (!p) throw Errors.forbidden('Profil professionnel requis');
    const { ibanEncrypted, ...safe } = p;
    void ibanEncrypted;
    const companyVehicles = p.companyId ? await this.prisma.providerVehicle.findMany({ where: { companyId: p.companyId, active: true } }) : [];
    return { ...safe, companyVehicles, checklist: await this.checklist(p.id), blockers: await this.eligibility.blockers(p.id) };
  }

  async update(u: AuthUser, dto: UpdateProviderDto) {
    const p = await this.profileOf(u);
    const { iban, schedule, ...rest } = dto;
    await this.prisma.providerProfile.update({
      where: { id: p.id },
      data: {
        ...rest,
        ...(schedule ? { schedule: schedule as Prisma.InputJsonValue } : {}),
        ...(iban ? { ibanEncrypted: this.crypto.encrypt(iban), ibanLast4: iban.slice(-4) } : {}),
      },
    });
    if (iban) await this.audit.log(u, 'provider.bank_details_updated', 'provider', p.id, { after: { ibanLast4: iban.slice(-4) } });
    return this.me(u);
  }

  async uploadDocument(u: AuthUser, dto: UploadDocumentDto, file: Express.Multer.File | undefined) {
    if (!file) throw Errors.invalid('FILE_REQUIRED', 'Fichier requis');
    const p = await this.prisma.providerProfile.findUnique({ where: { userId: u.id } });
    let target: { providerId?: string; companyId?: string; providerVehicleId?: string } = {};
    if (dto.forCompany) {
      if (!u.companyId || !['OWNER', 'MANAGER'].includes(u.companyRole ?? '')) throw Errors.forbidden('Réservé au responsable d’entreprise');
      target = { companyId: u.companyId };
    } else if (dto.providerVehicleId) {
      const v = await this.prisma.providerVehicle.findUnique({ where: { id: dto.providerVehicleId } });
      const ok = v && ((p && v.ownerProviderId === p.id) || (v.companyId && v.companyId === u.companyId && ['OWNER', 'MANAGER'].includes(u.companyRole ?? '')));
      if (!ok) throw Errors.forbidden('Véhicule non autorisé');
      target = { providerVehicleId: v!.id };
    } else {
      if (!p) throw Errors.forbidden('Profil professionnel requis');
      target = { providerId: p.id };
    }
    if (dto.expiresAt && new Date(dto.expiresAt) <= new Date()) throw Errors.invalid('DOCUMENT_EXPIRED', 'Le document est déjà expiré');
    const stored = await this.files.store(u.id, 'PROVIDER_DOCUMENT', file.buffer);
    return this.prisma.providerDocument.create({
      data: { ...target, type: dto.type, fileId: stored.id, expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null, issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : null },
    });
  }

  async setServices(u: AuthUser, serviceIds: string[]) {
    const p = await this.profileOf(u);
    if (p.kind === 'COMPANY_MEMBER' && u.companyRole === 'TECHNICIAN') throw Errors.forbidden('Les compétences sont attribuées par votre entreprise');
    const services = await this.prisma.service.findMany({ where: { id: { in: serviceIds }, active: true } });
    if (services.length !== new Set(serviceIds).size) throw Errors.invalid('SERVICE_INVALID', 'Prestation inconnue ou inactive');
    await this.prisma.$transaction([
      this.prisma.providerService.deleteMany({ where: { providerId: p.id, serviceId: { notIn: serviceIds } } }),
      ...serviceIds.map((serviceId) => this.prisma.providerService.upsert({ where: { providerId_serviceId: { providerId: p.id, serviceId } }, create: { providerId: p.id, serviceId }, update: { active: true } })),
    ]);
    return this.me(u);
  }

  async addVehicle(u: AuthUser, dto: ProviderVehicleDto) {
    const p = await this.profileOf(u);
    if (p.kind !== 'INDEPENDENT') throw Errors.forbidden('Les véhicules d’entreprise sont gérés par le responsable');
    const v = await this.prisma.providerVehicle.create({ data: { ...dto, plate: dto.plate.toUpperCase(), ownerProviderId: p.id } });
    if (!p.activeVehicleId) await this.prisma.providerProfile.update({ where: { id: p.id }, data: { activeVehicleId: v.id } });
    return v;
  }

  async updateVehicle(u: AuthUser, id: string, dto: ProviderVehicleDto) {
    const p = await this.profileOf(u);
    const v = await this.prisma.providerVehicle.findFirst({ where: { id, ownerProviderId: p.id } });
    if (!v) throw Errors.notFound('Véhicule');
    return this.prisma.providerVehicle.update({ where: { id }, data: { ...dto, plate: dto.plate.toUpperCase() } });
  }

  async setTariff(u: AuthUser, serviceId: string, dto: TariffDto) {
    const p = await this.profileOf(u);
    if (p.kind === 'COMPANY_MEMBER') throw Errors.forbidden('Les tarifs sont définis par votre entreprise');
    const offers = await this.prisma.providerService.findUnique({ where: { providerId_serviceId: { providerId: p.id, serviceId } } });
    if (!offers) throw Errors.invalid('SERVICE_NOT_OFFERED', 'Ajoutez d’abord cette prestation à votre profil');
    await this.assertTariffWithinRules(serviceId, dto);
    // N'affecte jamais une mission déjà acceptée : le devis y est figé (DEP-007)
    const data = { ...dto, extraFees: (dto.extraFees ?? []) as unknown as Prisma.InputJsonValue };
    return this.prisma.providerTariff.upsert({ where: { providerId_serviceId: { providerId: p.id, serviceId } }, create: { ...data, providerId: p.id, serviceId }, update: data });
  }

  /** Contrôle des plafonds plateforme sur les suppléments (ADM-004). */
  async assertTariffWithinRules(serviceId: string, dto: TariffDto) {
    const rule = await this.prisma.pricingRule.findFirst({ where: { serviceId, zoneId: null, active: true }, orderBy: { effectiveFrom: 'desc' } });
    if (!rule) return;
    if (dto.nightSurchargeBps > rule.maxNightSurchargeBps) throw Errors.invalid('SURCHARGE_TOO_HIGH', `Supplément de nuit plafonné à ${rule.maxNightSurchargeBps / 100} %`);
    if (dto.weekendSurchargeBps > rule.maxWeekendSurchargeBps) throw Errors.invalid('SURCHARGE_TOO_HIGH', `Supplément week-end plafonné à ${rule.maxWeekendSurchargeBps / 100} %`);
  }

  async addArea(u: AuthUser, dto: ServiceAreaDto) {
    const p = await this.profileOf(u);
    if (p.kind === 'COMPANY_MEMBER') throw Errors.forbidden('Les zones sont définies par votre entreprise');
    return this.prisma.serviceArea.create({ data: { ...dto, providerId: p.id } });
  }

  async removeArea(u: AuthUser, id: string) {
    const p = await this.profileOf(u);
    const res = await this.prisma.serviceArea.deleteMany({ where: { id, providerId: p.id } });
    if (!res.count) throw Errors.notFound('Zone');
    return { ok: true };
  }

  /** Complétude du dossier avant soumission. */
  async checklist(providerId: string) {
    const p = await this.prisma.providerProfile.findUniqueOrThrow({
      where: { id: providerId },
      include: { services: true, tariffs: true, serviceAreas: true, ownedVehicles: true, documents: true, company: { include: { serviceAreas: true, tariffs: true, documents: true } } },
    });
    const docs = [...p.documents, ...(p.company?.documents ?? [])].filter((d) => d.status !== 'REJECTED' && (!d.expiresAt || d.expiresAt > new Date()));
    const has = (t: DocumentType) => docs.some((d) => d.type === t);
    const required = p.kind === 'INDEPENDENT' ? BASE_REQUIRED_DOCS.INDEPENDENT : [...BASE_REQUIRED_DOCS.MEMBER];
    return {
      identity: !!p.siret || p.kind === 'COMPANY_MEMBER',
      documents: required.every(has),
      missingDocuments: required.filter((t) => !has(t)),
      services: p.services.length > 0,
      tariffs: p.kind === 'COMPANY_MEMBER' ? (p.company?.tariffs.length ?? 0) > 0 : p.services.every((s) => p.tariffs.some((t) => t.serviceId === s.serviceId)),
      areas: p.kind === 'COMPANY_MEMBER' ? (p.company?.serviceAreas.length ?? 0) > 0 : p.serviceAreas.length > 0,
      vehicles: p.kind === 'COMPANY_MEMBER' || p.ownedVehicles.length > 0,
      bankDetails: p.kind === 'COMPANY_MEMBER' || !!p.ibanLast4 || !!p.stripeAccountId,
    };
  }

  async submit(u: AuthUser) {
    const p = await this.profileOf(u);
    if (!['BROUILLON', 'COMPLEMENT_REQUIRED', 'REFUSE'].includes(p.verificationStatus)) throw Errors.conflict('ALREADY_SUBMITTED', 'Dossier déjà soumis');
    const c = await this.checklist(p.id);
    const missing = Object.entries(c).filter(([k, v]) => k !== 'missingDocuments' && v === false).map(([k]) => k);
    if (missing.length) throw Errors.invalid('PROFILE_INCOMPLETE', 'Dossier incomplet', { missing, missingDocuments: c.missingDocuments });
    await this.prisma.providerProfile.update({ where: { id: p.id }, data: { verificationStatus: 'SOUMIS', submittedAt: new Date() } });
    await this.audit.log(u, 'provider.submitted', 'provider', p.id);
    return { status: 'SOUMIS' };
  }

  /** Disponibilité (DEP-004) : EN_LIGNE uniquement si éligible ; OCCUPE est géré par le système. */
  async setAvailability(u: AuthUser, dto: AvailabilityDto) {
    const p = await this.profileOf(u);
    if (dto.status === 'HORS_LIGNE') {
      if (p.availability === 'OCCUPE') throw Errors.conflict('MISSION_IN_PROGRESS', 'Terminez votre mission en cours avant de vous déconnecter');
      await this.prisma.providerProfile.update({ where: { id: p.id }, data: { availability: 'HORS_LIGNE' } });
      return { availability: 'HORS_LIGNE' };
    }
    if (dto.vehicleId) {
      const v = await this.prisma.providerVehicle.findFirst({ where: { id: dto.vehicleId, active: true, OR: [{ ownerProviderId: p.id }, ...(p.companyId ? [{ companyId: p.companyId }] : [])] } });
      if (!v) throw Errors.forbidden('Véhicule non autorisé');
      // Un véhicule d'entreprise ne peut être utilisé que par un seul collaborateur en ligne à la fois
      const inUse = await this.prisma.providerProfile.findFirst({ where: { activeVehicleId: v.id, id: { not: p.id }, availability: { not: 'HORS_LIGNE' } } });
      if (inUse) throw Errors.conflict('VEHICLE_IN_USE', 'Ce véhicule est déjà utilisé par un autre collaborateur');
      await this.prisma.providerProfile.update({ where: { id: p.id }, data: { activeVehicleId: v.id } });
    }
    const blockers = await this.eligibility.blockers(p.id);
    if (blockers.length) throw Errors.invalid('NOT_ELIGIBLE', 'Vous ne pouvez pas encore recevoir de missions', { blockers });
    if (dto.lat == null || dto.lng == null) {
      if (!p.currentLat || !p.lastLocationAt || Date.now() - p.lastLocationAt.getTime() > 10 * 60_000) throw Errors.invalid('LOCATION_REQUIRED', 'Position GPS requise pour passer en ligne');
    }
    await this.prisma.providerProfile.updateMany({
      where: { id: p.id, availability: { not: 'OCCUPE' } },
      data: { availability: 'EN_LIGNE', ...(dto.lat != null && dto.lng != null ? { currentLat: dto.lat, currentLng: dto.lng, lastLocationAt: new Date() } : {}) },
    });
    return { availability: (await this.prisma.providerProfile.findUniqueOrThrow({ where: { id: p.id } })).availability };
  }

  async updateLocation(u: AuthUser, lat: number, lng: number) {
    const p = await this.profileOf(u);
    await this.prisma.providerProfile.update({ where: { id: p.id }, data: { currentLat: lat, currentLng: lng, lastLocationAt: new Date() } });
    return { ok: true };
  }

  /** Tableau de bord revenus (DEP-008) : CA, commission, net, versements. */
  async earnings(u: AuthUser, from?: Date, to?: Date) {
    const p = await this.profileOf(u);
    const range = { gte: from ?? new Date(Date.now() - 30 * 86_400_000), lte: to ?? new Date() };
    const [missions, active, completed, commissions, payments, payoutsPaid, payoutsPending] = await Promise.all([
      this.prisma.serviceRequest.count({ where: { assignedProviderId: p.id, createdAt: range } }),
      this.prisma.serviceRequest.count({ where: { assignedProviderId: p.id, status: { in: ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'] } } }),
      this.prisma.serviceRequest.count({ where: { assignedProviderId: p.id, status: { in: ['COMPLETED', 'PAYMENT_PENDING', 'PAID'] }, createdAt: range } }),
      this.prisma.commission.aggregate({ where: { providerId: p.id, createdAt: range }, _sum: { baseCents: true, amountCents: true, reversedCents: true } }),
      this.prisma.payment.findMany({ where: { request: { assignedProviderId: p.id }, status: { in: ['SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'] }, paidAt: range }, include: { quote: { include: { items: true } } } }),
      this.prisma.payout.aggregate({ where: { providerId: p.id, status: 'PAID', createdAt: range }, _sum: { amountCents: true } }),
      this.prisma.payout.aggregate({ where: { providerId: p.id, status: { in: ['PENDING', 'IN_TRANSIT'] } }, _sum: { amountCents: true } }),
    ]);
    // TVA collectée pour le compte du professionnel = TVA des lignes hors frais de service plateforme
    const providerVat = payments.reduce(
      (s, x) => s + (x.quote?.items ?? []).filter((i) => !i.platformFee).reduce((a, i) => a + Math.round((i.totalHtCents * i.vatRateBps) / 10_000), 0),
      0,
    );
    const commissionHt = (commissions._sum.amountCents ?? 0) - (commissions._sum.reversedCents ?? 0);
    return {
      period: range,
      missions, activeMissions: active, completedMissions: completed,
      revenueHtCents: commissions._sum.baseCents ?? 0,
      vatCollectedCents: providerVat,
      commissionHtCents: commissionHt,
      commissionVatCents: Math.round(commissionHt * 0.2),
      refundedCents: payments.reduce((s, x) => s + x.refundedCents, 0),
      payoutsPaidCents: payoutsPaid._sum.amountCents ?? 0,
      payoutsPendingCents: payoutsPending._sum.amountCents ?? 0,
      rating: { avg: p.ratingAvg, count: p.ratingCount },
    };
  }

  reviews(u: AuthUser) {
    return this.profileOf(u).then((p) =>
      this.prisma.review.findMany({ where: { providerId: p.id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, overall: true, punctuality: true, professionalism: true, quality: true, communication: true, comment: true, createdAt: true } }),
    );
  }

  async paymentOnboarding(u: AuthUser, gateway: PaymentGateway) {
    const p = await this.profileOf(u);
    if (p.kind !== 'INDEPENDENT') throw Errors.forbidden('Le compte de paiement est celui de votre entreprise');
    let accountId = p.stripeAccountId;
    if (!accountId) {
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
      accountId = (await gateway.createConnectedAccount({ email: user.email, businessType: 'individual', providerId: p.id })).accountId;
      await this.prisma.providerProfile.update({ where: { id: p.id }, data: { stripeAccountId: accountId } });
    }
    return gateway.onboardingLink(accountId, `${this.cfg.publicWebUrl}/pro/onboarding?payments=done`, `${this.cfg.publicWebUrl}/pro/onboarding?payments=retry`);
  }

  async documentsStatus(u: AuthUser) {
    const p = await this.profileOf(u);
    const docs = await this.prisma.providerDocument.findMany({ where: { OR: [{ providerId: p.id }, ...(p.companyId ? [{ companyId: p.companyId }] : [])] }, orderBy: { createdAt: 'desc' } });
    return docs.map((d) => ({ ...d, valid: isDocValid(d) }));
  }
}
