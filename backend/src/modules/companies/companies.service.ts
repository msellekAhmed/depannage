import { Injectable } from '@nestjs/common';
import { CompanyRole, Prisma } from '@prisma/client';
import { AppConfig } from '../../config/app-config';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { CryptoService } from '../../common/crypto/crypto.service';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { SmsService } from '../auth/sms.service';
import { PaymentGateway } from '../payments/gateway';
import { ProviderVehicleDto, ServiceAreaDto, TariffDto } from '../providers/providers.dto';
import { ProvidersService } from '../providers/providers.service';

/** Espace entreprise (DEP-009) — séparation stricte des données par entreprise (REG-018, §24). */
@Injectable()
export class CompaniesService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private sms: SmsService,
    private crypto: CryptoService,
    private audit: AuditService,
    private providers: ProvidersService,
    private cfg: AppConfig,
  ) {}

  /** Toutes les opérations sont restreintes à l'entreprise du jeton et à un rôle de gestion. */
  private async managed(u: AuthUser) {
    if (!u.companyId) throw Errors.forbidden('Compte entreprise requis');
    const m = await this.prisma.companyMember.findFirst({ where: { companyId: u.companyId, userId: u.id, active: true, role: { in: ['OWNER', 'MANAGER'] } } });
    if (!m) throw Errors.forbidden('Réservé aux responsables de l’entreprise');
    return u.companyId;
  }

  async me(u: AuthUser) {
    const id = await this.managed(u);
    const c = await this.prisma.company.findUniqueOrThrow({
      where: { id },
      include: {
        members: { include: { user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } } } },
        providers: { select: { id: true, userId: true, availability: true, authorizedByCompany: true, verificationStatus: true, activeVehicleId: true, ratingAvg: true, ratingCount: true, services: { select: { serviceId: true } } } },
        vehicles: true, tariffs: true, serviceAreas: true, documents: { orderBy: { createdAt: 'desc' } },
      },
    });
    const { ibanEncrypted, ...safe } = c;
    void ibanEncrypted;
    return safe;
  }

  async update(u: AuthUser, dto: { tradeName?: string; billingEmail?: string; billingAddress?: string; iban?: string; vatNumber?: string }) {
    const id = await this.managed(u);
    const { iban, ...rest } = dto;
    await this.prisma.company.update({ where: { id }, data: { ...rest, ...(iban ? { ibanEncrypted: this.crypto.encrypt(iban), ibanLast4: iban.slice(-4) } : {}) } });
    if (iban) await this.audit.log(u, 'company.bank_details_updated', 'company', id, { after: { ibanLast4: iban.slice(-4) } });
    return this.me(u);
  }

  /** Création d'un collaborateur : compte personnel rattaché, activation par SMS (mot de passe défini via OTP). */
  async createMember(u: AuthUser, dto: { firstName: string; lastName: string; phone: string; email?: string; role: CompanyRole }) {
    const companyId = await this.managed(u);
    if (dto.role === 'OWNER') throw Errors.invalid('ROLE_INVALID', 'Rôle non autorisé');
    const phone = this.auth.phone(dto.phone);
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (user) {
      const other = await this.prisma.companyMember.findFirst({ where: { userId: user.id, active: true, companyId: { not: companyId } } });
      if (other) throw Errors.conflict('MEMBER_OF_OTHER_COMPANY', 'Cette personne est déjà rattachée à une autre entreprise');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      if (!user) {
        user = await tx.user.create({ data: { firstName: dto.firstName, lastName: dto.lastName, phone, email: dto.email?.toLowerCase(), roles: ['PROVIDER'] } });
      } else {
        await tx.user.update({ where: { id: user.id }, data: { roles: [...new Set([...user.roles, 'PROVIDER' as const])] } });
      }
      const member = await tx.companyMember.upsert({ where: { companyId_userId: { companyId, userId: user.id } }, create: { companyId, userId: user.id, role: dto.role }, update: { role: dto.role, active: true } });
      const profile = await tx.providerProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, kind: 'COMPANY_MEMBER', companyId, authorizedByCompany: false },
        update: { companyId, kind: 'COMPANY_MEMBER' },
      });
      return { member, profile };
    });
    await this.sms.send(phone, `${dto.firstName}, vous avez été ajouté(e) à une équipe de dépannage. Activez votre compte via « Mot de passe oublié » dans l’application.`);
    await this.audit.log(u, 'company.member_created', 'company_member', result.member.id, { after: { phone: phone.slice(0, 6) + '…', role: dto.role } });
    return result;
  }

  private async memberProfile(companyId: string, providerId: string) {
    const p = await this.prisma.providerProfile.findFirst({ where: { id: providerId, companyId } });
    if (!p) throw Errors.notFound('Collaborateur');
    return p;
  }

  async updateMember(u: AuthUser, providerId: string, dto: { active?: boolean; authorized?: boolean; role?: CompanyRole; vehicleId?: string | null; serviceIds?: string[]; forceOffline?: boolean }) {
    const companyId = await this.managed(u);
    const p = await this.memberProfile(companyId, providerId);
    if (dto.vehicleId) {
      const v = await this.prisma.providerVehicle.findFirst({ where: { id: dto.vehicleId, companyId, active: true } });
      if (!v) throw Errors.notFound('Véhicule');
    }
    if (dto.serviceIds) {
      // Compétences attribuées par l'entreprise, limitées aux prestations tarifées par l'entreprise
      const tariffs = await this.prisma.providerTariff.findMany({ where: { companyId, serviceId: { in: dto.serviceIds } } });
      if (tariffs.length !== new Set(dto.serviceIds).size) throw Errors.invalid('TARIFF_MISSING', 'Définissez d’abord le tarif entreprise de chaque prestation');
    }
    await this.prisma.$transaction(async (tx) => {
      if (dto.active !== undefined) {
        await tx.companyMember.updateMany({ where: { companyId, userId: p.userId }, data: { active: dto.active } });
        if (!dto.active) await tx.providerProfile.update({ where: { id: p.id }, data: { authorizedByCompany: false, availability: p.availability === 'OCCUPE' ? 'OCCUPE' : 'HORS_LIGNE' } });
      }
      if (dto.role && dto.role !== 'OWNER') await tx.companyMember.updateMany({ where: { companyId, userId: p.userId }, data: { role: dto.role } });
      if (dto.authorized !== undefined) await tx.providerProfile.update({ where: { id: p.id }, data: { authorizedByCompany: dto.authorized, ...(dto.authorized ? {} : { availability: p.availability === 'OCCUPE' ? 'OCCUPE' : 'HORS_LIGNE' }) } });
      if (dto.vehicleId !== undefined) await tx.providerProfile.update({ where: { id: p.id }, data: { activeVehicleId: dto.vehicleId } });
      if (dto.forceOffline && p.availability === 'EN_LIGNE') await tx.providerProfile.update({ where: { id: p.id }, data: { availability: 'HORS_LIGNE' } });
      if (dto.serviceIds) {
        await tx.providerService.deleteMany({ where: { providerId: p.id, serviceId: { notIn: dto.serviceIds } } });
        for (const serviceId of dto.serviceIds) {
          await tx.providerService.upsert({ where: { providerId_serviceId: { providerId: p.id, serviceId } }, create: { providerId: p.id, serviceId }, update: { active: true } });
        }
      }
      // Le dossier du collaborateur suit celui de l'entreprise une fois ses documents personnels fournis
      if (p.verificationStatus === 'BROUILLON' && dto.authorized) await tx.providerProfile.update({ where: { id: p.id }, data: { verificationStatus: 'SOUMIS', submittedAt: new Date() } });
    });
    await this.audit.log(u, 'company.member_updated', 'provider', p.id, { after: dto });
    return this.me(u);
  }

  async addVehicle(u: AuthUser, dto: ProviderVehicleDto) {
    const companyId = await this.managed(u);
    return this.prisma.providerVehicle.create({ data: { ...dto, plate: dto.plate.toUpperCase(), companyId } });
  }

  async updateVehicle(u: AuthUser, id: string, dto: ProviderVehicleDto) {
    const companyId = await this.managed(u);
    const v = await this.prisma.providerVehicle.findFirst({ where: { id, companyId } });
    if (!v) throw Errors.notFound('Véhicule');
    return this.prisma.providerVehicle.update({ where: { id }, data: { ...dto, plate: dto.plate.toUpperCase() } });
  }

  async setTariff(u: AuthUser, serviceId: string, dto: TariffDto) {
    const companyId = await this.managed(u);
    await this.providers.assertTariffWithinRules(serviceId, dto);
    const data = { ...dto, extraFees: (dto.extraFees ?? []) as unknown as Prisma.InputJsonValue };
    return this.prisma.providerTariff.upsert({ where: { companyId_serviceId: { companyId, serviceId } }, create: { ...data, companyId, serviceId }, update: data });
  }

  async addArea(u: AuthUser, dto: ServiceAreaDto) {
    const companyId = await this.managed(u);
    return this.prisma.serviceArea.create({ data: { ...dto, companyId } });
  }

  async removeArea(u: AuthUser, id: string) {
    const companyId = await this.managed(u);
    const r = await this.prisma.serviceArea.deleteMany({ where: { id, companyId } });
    if (!r.count) throw Errors.notFound('Zone');
    return { ok: true };
  }

  async submit(u: AuthUser) {
    const companyId = await this.managed(u);
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId }, include: { documents: true, vehicles: true, tariffs: true, serviceAreas: true } });
    const missing: string[] = [];
    for (const t of ['KBIS', 'INSURANCE_RC_PRO'] as const) if (!c.documents.some((d) => d.type === t && d.status !== 'REJECTED')) missing.push(`DOC_${t}`);
    if (!c.vehicles.length) missing.push('VEHICLES');
    if (!c.tariffs.length) missing.push('TARIFFS');
    if (!c.serviceAreas.length) missing.push('AREAS');
    if (!c.ibanLast4 && !c.stripeAccountId) missing.push('BANK_DETAILS');
    if (missing.length) throw Errors.invalid('COMPANY_INCOMPLETE', 'Dossier entreprise incomplet', { missing });
    await this.prisma.company.update({ where: { id: companyId }, data: { verificationStatus: 'SOUMIS', submittedAt: new Date() } });
    await this.audit.log(u, 'company.submitted', 'company', companyId);
    return { status: 'SOUMIS' };
  }

  async interventions(u: AuthUser, scope: 'active' | 'all' = 'all') {
    const companyId = await this.managed(u);
    return this.prisma.serviceRequest.findMany({
      where: { intervention: { companyId }, ...(scope === 'active' ? { status: { in: ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'] } } : {}) },
      include: { service: { select: { name: true } }, intervention: { select: { providerId: true, providerVehicleId: true, acceptedAt: true, completedAt: true } }, quotes: { where: { status: 'ACCEPTED' }, select: { totalTtcCents: true } } },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
  }

  async revenue(u: AuthUser, from?: Date, to?: Date) {
    const companyId = await this.managed(u);
    const range = { gte: from ?? new Date(Date.now() - 30 * 86_400_000), lte: to ?? new Date() };
    const [commissions, payoutsPaid, payoutsPending, missions] = await Promise.all([
      this.prisma.commission.aggregate({ where: { companyId, createdAt: range }, _sum: { baseCents: true, amountCents: true, reversedCents: true } }),
      this.prisma.payout.aggregate({ where: { companyId, status: 'PAID', createdAt: range }, _sum: { amountCents: true } }),
      this.prisma.payout.aggregate({ where: { companyId, status: { in: ['PENDING', 'IN_TRANSIT'] } }, _sum: { amountCents: true } }),
      this.prisma.intervention.groupBy({ by: ['providerId'], where: { companyId, createdAt: range }, _count: true }),
    ]);
    return {
      period: range,
      revenueHtCents: commissions._sum.baseCents ?? 0,
      commissionHtCents: (commissions._sum.amountCents ?? 0) - (commissions._sum.reversedCents ?? 0),
      payoutsPaidCents: payoutsPaid._sum.amountCents ?? 0,
      payoutsPendingCents: payoutsPending._sum.amountCents ?? 0,
      missionsByMember: missions.map((m) => ({ providerId: m.providerId, count: m._count })),
    };
  }

  async paymentOnboarding(u: AuthUser, gateway: PaymentGateway) {
    const companyId = await this.managed(u);
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    let accountId = c.stripeAccountId;
    if (!accountId) {
      accountId = (await gateway.createConnectedAccount({ email: c.billingEmail, businessType: 'company', providerId: companyId })).accountId;
      await this.prisma.company.update({ where: { id: companyId }, data: { stripeAccountId: accountId } });
    }
    return gateway.onboardingLink(accountId, `${this.cfg.publicWebUrl}/pro/entreprise?payments=done`, `${this.cfg.publicWebUrl}/pro/entreprise?payments=retry`);
  }
}
