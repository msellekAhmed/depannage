import { Injectable } from '@nestjs/common';
import { CompanyRole, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../../common/settings/settings.service';
import { AuthService } from '../auth/auth.service';
import { SmsService } from '../auth/sms.service';
import { MailService } from '../auth/mail.service';
import { AppConfig } from '../../config/app-config';
import { ProviderVehicleDto, ServiceAreaDto } from '../providers/providers.dto';
import { ProvidersService } from '../providers/providers.service';

/** Espace entreprise (DEP-009) — séparation stricte des données par entreprise (REG-018, §24). */
@Injectable()
export class CompaniesService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private sms: SmsService,
    private mail: MailService,
    private cfg: AppConfig,
    private audit: AuditService,
    private settings: SettingsService,
    private providers: ProvidersService,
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
        vehicles: true, serviceAreas: true, documents: { orderBy: { createdAt: 'desc' } },
      },
    });
    return c;
  }

  async update(u: AuthUser, dto: { tradeName?: string; billingEmail?: string; billingAddress?: string; vatNumber?: string }) {
    const id = await this.managed(u);
    await this.prisma.company.update({ where: { id }, data: dto });
    await this.audit.log(u, 'company.updated', 'company', id, { after: dto });
    return this.me(u);
  }

  /** Création d'un collaborateur : compte personnel rattaché, activation par SMS (mot de passe défini via OTP). */
  async createMember(u: AuthUser, dto: { firstName: string; lastName: string; phone: string; email?: string; role: CompanyRole }) {
    const companyId = await this.managed(u);
    if (dto.role === 'OWNER') throw Errors.invalid('ROLE_INVALID', 'Rôle non autorisé');
    const phone = this.auth.phone(dto.phone);
    if (this.cfg.verificationChannel === 'email' && !dto.email && !(await this.prisma.user.findUnique({ where: { phone }, select: { email: true } }))?.email) {
      throw Errors.invalid('EMAIL_REQUIRED', 'Adresse e-mail obligatoire : votre collaborateur y recevra son invitation');
    }
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (user) {
      const other = await this.prisma.companyMember.findFirst({ where: { userId: user.id, active: true, companyId: { not: companyId } } });
      if (other) throw Errors.conflict('MEMBER_OF_OTHER_COMPANY', 'Cette personne est déjà rattachée à une autre entreprise');
    }
    // Mode lancement (justificatifs facultatifs) : un dépanneur ajouté par son responsable est autorisé d'office
    const autoAuthorize = dto.role === 'TECHNICIAN' && !(await this.settings.get('providers.documentsRequired'));
    const result = await this.prisma.$transaction(async (tx) => {
      if (!user) {
        user = await tx.user.create({ data: { firstName: dto.firstName, lastName: dto.lastName, phone, email: dto.email?.toLowerCase(), roles: ['PROVIDER'] } });
      } else {
        await tx.user.update({ where: { id: user.id }, data: { roles: [...new Set([...user.roles, 'PROVIDER' as const])] } });
      }
      const member = await tx.companyMember.upsert({ where: { companyId_userId: { companyId, userId: user.id } }, create: { companyId, userId: user.id, role: dto.role }, update: { role: dto.role, active: true } });
      const profile = await tx.providerProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, kind: 'COMPANY_MEMBER', companyId, authorizedByCompany: autoAuthorize },
        update: { companyId, kind: 'COMPANY_MEMBER', ...(autoAuthorize ? { authorizedByCompany: true } : {}) },
      });
      if (autoAuthorize) await this.prepareMember(tx, await tx.company.findUniqueOrThrow({ where: { id: companyId } }), profile.id);
      return { member, profile };
    });
    const invite = `${dto.firstName}, vous avez été ajouté(e) à une équipe de dépannage sur Towzly. Activez votre compte via « Mot de passe oublié » dans l’application ou sur ${this.cfg.publicWebUrl}/mot-de-passe.`;
    const to = dto.email?.toLowerCase() ?? (await this.prisma.user.findUnique({ where: { phone }, select: { email: true } }))?.email;
    if (this.cfg.verificationChannel === 'email' && to) await this.mail.send(to, 'Invitation à rejoindre une équipe Towzly', invite);
    else if (this.cfg.verificationChannel === 'sms') await this.sms.send(phone, invite);
    await this.audit.log(u, 'company.member_created', 'company_member', result.member.id, { after: { phone: phone.slice(0, 6) + '…', role: dto.role } });
    return result;
  }

  private async memberProfile(companyId: string, providerId: string) {
    const p = await this.prisma.providerProfile.findFirst({ where: { id: providerId, companyId } });
    if (!p) throw Errors.notFound('Collaborateur');
    return p;
  }

  async updateMember(u: AuthUser, providerId: string, dto: { active?: boolean; authorized?: boolean; role?: CompanyRole; vehicleId?: string | null; serviceIds?: string[]; forceOffline?: boolean; goOnline?: boolean }) {
    const companyId = await this.managed(u);
    const p = await this.memberProfile(companyId, providerId);
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    if (dto.vehicleId) {
      const v = await this.prisma.providerVehicle.findFirst({ where: { id: dto.vehicleId, companyId, active: true } });
      if (!v) throw Errors.notFound('Véhicule');
    }
    if (dto.serviceIds) {
      // Compétences attribuées par l'entreprise, parmi les prestations actives du catalogue
      const n = await this.prisma.service.count({ where: { id: { in: dto.serviceIds }, active: true } });
      if (n !== new Set(dto.serviceIds).size) throw Errors.invalid('SERVICE_INVALID', 'Prestation inconnue ou inactive');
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
      if (dto.authorized) await this.prepareMember(tx, company, p.id);
    });
    if (dto.goOnline) await this.providers.goOnline(p.id, {});
    await this.audit.log(u, 'company.member_updated', 'provider', p.id, { after: dto });
    return this.me(u);
  }

  /**
   * Autorisation d'un collaborateur : son dossier suit celui de l'entreprise. Inscription facilitée
   * (justificatifs facultatifs) : entreprise validée ⇒ collaborateur validé d'office. Si rien n'est
   * encore attribué, un véhicule libre de l'entreprise et les prestations (toutes en mode lancement, sinon
   * celles sans justificatif spécifique) lui sont affectés (modifiables via « Compétences »).
   */
  private async prepareMember(tx: Prisma.TransactionClient, company: { id: string; verificationStatus: string }, providerId: string) {
    const p = await tx.providerProfile.findUniqueOrThrow({ where: { id: providerId }, include: { services: true } });
    const auto = company.verificationStatus === 'APPROUVE' && !(await this.settings.get('providers.documentsRequired'));
    if (['BROUILLON', 'SOUMIS', 'EN_VERIFICATION'].includes(p.verificationStatus)) {
      await tx.providerProfile.update({ where: { id: p.id }, data: auto ? { verificationStatus: 'APPROUVE', approvedAt: new Date() } : { verificationStatus: 'SOUMIS', submittedAt: p.submittedAt ?? new Date() } });
    }
    if (!p.activeVehicleId) {
      const used = (await tx.providerProfile.findMany({ where: { companyId: company.id, activeVehicleId: { not: null }, id: { not: p.id } }, select: { activeVehicleId: true } })).map((x) => x.activeVehicleId!);
      const v = await tx.providerVehicle.findFirst({ where: { companyId: company.id, active: true, id: { notIn: used } }, orderBy: { createdAt: 'asc' } });
      if (v) await tx.providerProfile.update({ where: { id: p.id }, data: { activeVehicleId: v.id } });
    }
    if (!p.services.length) {
      const services = await tx.service.findMany({ where: { active: true, ...(auto ? {} : { requiredDocuments: { isEmpty: true } }) }, select: { id: true } });
      await tx.providerService.createMany({ data: services.map((sv) => ({ providerId: p.id, serviceId: sv.id })), skipDuplicates: true });
    }
  }

  /** Le responsable intervient aussi : profil d'intervenant rattaché à l'entreprise. */
  async ownerAsTechnician(u: AuthUser) {
    const companyId = await this.managed(u);
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { providerProfile: true } });
    if (user.providerProfile && user.providerProfile.companyId !== companyId) throw Errors.conflict('ALREADY_PROVIDER', 'Profil professionnel déjà existant');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.id }, data: { roles: [...new Set([...user.roles, 'PROVIDER' as const])] } });
      const p = user.providerProfile ?? (await tx.providerProfile.create({ data: { userId: u.id, kind: 'COMPANY_MEMBER', companyId, authorizedByCompany: true } }));
      if (!p.authorizedByCompany) await tx.providerProfile.update({ where: { id: p.id }, data: { authorizedByCompany: true } });
      await this.prepareMember(tx, company, p.id);
    });
    await this.audit.log(u, 'company.owner_as_technician', 'company', companyId, {});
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
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId }, include: { documents: true, vehicles: true, serviceAreas: true } });
    const missing: string[] = [];
    // Justificatifs facultatifs au lancement (paramètre admin providers.documentsRequired)
    const docsRequired = !!(await this.settings.get('providers.documentsRequired'));
    if (docsRequired) for (const t of ['KBIS', 'INSURANCE_RC_PRO'] as const) if (!c.documents.some((d) => d.type === t && d.status !== 'REJECTED')) missing.push(`DOC_${t}`);
    if (!c.vehicles.length) missing.push('VEHICLES');
    if (!c.serviceAreas.length) missing.push('AREAS');
    if (missing.length) throw Errors.invalid('COMPANY_INCOMPLETE', 'Dossier entreprise incomplet', { missing });
    await this.prisma.company.update({ where: { id: companyId }, data: { verificationStatus: 'SOUMIS', submittedAt: new Date() } });
    await this.audit.log(u, 'company.submitted', 'company', companyId);
    return { status: 'SOUMIS' };
  }

  async interventions(u: AuthUser, scope: 'active' | 'all' = 'all') {
    const companyId = await this.managed(u);
    return this.prisma.serviceRequest.findMany({
      where: { intervention: { companyId }, ...(scope === 'active' ? { status: { in: ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'] } } : {}) },
      include: { service: { select: { name: true } }, intervention: { select: { providerId: true, providerVehicleId: true, acceptedAt: true, completedAt: true, finalPriceCents: true } }, quotes: { where: { status: 'ACCEPTED' }, select: { totalTtcCents: true } } },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
  }

  /** Activité de l'entreprise : montants réglés en espèces aux collaborateurs (aucune commission plateforme). */
  async revenue(u: AuthUser, from?: Date, to?: Date) {
    const companyId = await this.managed(u);
    const range = { gte: from ?? new Date(Date.now() - 30 * 86_400_000), lte: to ?? new Date() };
    const [cash, missions] = await Promise.all([
      this.prisma.intervention.aggregate({ where: { companyId, completedAt: range, finalPriceCents: { not: null } }, _sum: { finalPriceCents: true }, _avg: { finalPriceCents: true }, _count: true }),
      this.prisma.intervention.groupBy({ by: ['providerId'], where: { companyId, createdAt: range }, _count: true, _sum: { finalPriceCents: true } }),
    ]);
    return {
      period: range,
      completedMissions: cash._count,
      cashCollectedCents: cash._sum.finalPriceCents ?? 0,
      averagePriceCents: Math.round(cash._avg.finalPriceCents ?? 0),
      platformFeesCents: 0,
      missionsByMember: missions.map((m) => ({ providerId: m.providerId, count: m._count, cashCollectedCents: m._sum.finalPriceCents ?? 0 })),
    };
  }
}
