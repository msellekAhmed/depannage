import { Injectable } from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { FilesService } from '../../common/files/files.service';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../../common/settings/settings.service';
import { AuthService } from '../auth/auth.service';
import { OtpService } from '../auth/otp.service';
import { TrackingService } from '../tracking/tracking.service';
import { BASE_REQUIRED_DOCS, EligibilityService, isDocValid } from './eligibility.service';
import { AvailabilityDto, ProviderVehicleDto, RegisterProviderDto, ServiceAreaDto, UpdateProviderDto, UploadDocumentDto } from './providers.dto';

@Injectable()
export class ProvidersService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private otp: OtpService,
    private files: FilesService,
    private eligibility: EligibilityService,
    private audit: AuditService,
    private tracking: TrackingService,
    private settings: SettingsService,
  ) {}

  /** Inscription professionnelle (DEP-001, parcours C et D). */
  async register(dto: RegisterProviderDto, current?: AuthUser) {
    const countryCode = this.auth.country();
    // Identifiant d'entreprise : SIRET à 14 chiffres en France, numéro local ailleurs
    const bizId = (v?: string) => {
      if (!v) return v;
      const clean = v.replace(/\s+/g, '').toUpperCase();
      if (countryCode === 'FR' && !/^\d{14}$/.test(clean)) throw Errors.invalid('SIRET_INVALID', 'SIRET invalide (14 chiffres)');
      return clean;
    };
    dto.siret = bizId(dto.siret);
    if (dto.company) dto.company.siret = bizId(dto.company.siret)!;
    if (dto.accountType === 'COMPANY' && !dto.company) throw Errors.invalid('COMPANY_REQUIRED', 'Informations entreprise obligatoires');
    if (dto.accountType === 'COMPANY' && (await this.prisma.company.findUnique({ where: { siret: dto.company!.siret } }))) {
      throw Errors.conflict('SIRET_TAKEN', 'Une entreprise est déjà inscrite avec ce numéro');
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
          firstName: dto.account.firstName, lastName: dto.account.lastName, phone, email, roles: [], countryCode,
          ...(dto.account.city?.trim() ? { city: dto.account.city.trim() } : {}),
          passwordHash: await bcrypt.hash(dto.account.password, 12), termsAcceptedAt: now, privacyAcceptedAt: now,
        },
      });
      userId = u.id;
      otpInfo = { ...(await this.otp.send(phone, 'verify', email)) };
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { providerProfile: true } });
    if (user.providerProfile) throw Errors.conflict('ALREADY_PROVIDER', 'Profil professionnel déjà existant');

    const result = await this.prisma.$transaction(async (tx) => {
      const roles = new Set(user.roles);
      if (dto.accountType === 'INDEPENDENT') {
        roles.add('PROVIDER');
        await tx.user.update({ where: { id: user.id }, data: { roles: [...roles] } });
        const p = await tx.providerProfile.create({ data: { userId: user.id, kind: 'INDEPENDENT', siret: dto.siret, legalStatus: dto.legalStatus, address: dto.address, countryCode } });
        return { providerId: p.id };
      }
      const c = dto.company!;
      roles.add('COMPANY_ADMIN');
      if (dto.ownerIsTechnician) roles.add('PROVIDER');
      await tx.user.update({ where: { id: user.id }, data: { roles: [...roles] } });
      const company = await tx.company.create({ data: { ...c, countryCode, members: { create: { userId: user.id, role: 'OWNER' } } } });
      let providerId: string | undefined;
      if (dto.ownerIsTechnician) {
        const p = await tx.providerProfile.create({ data: { userId: user.id, kind: 'COMPANY_MEMBER', companyId: company.id, authorizedByCompany: true, countryCode } });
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
        serviceAreas: true,
      },
    });
    if (!p) throw Errors.forbidden('Profil professionnel requis');
    const companyVehicles = p.companyId ? await this.prisma.providerVehicle.findMany({ where: { companyId: p.companyId, active: true } }) : [];
    return {
      ...p, companyVehicles, checklist: await this.checklist(p.id), blockers: await this.eligibility.blockers(p.id),
      // Rappel : justificatifs manquants ou en attente de validation (facultatifs si documentsRequired = false)
      documentsRequired: await this.eligibility.documentsRequired(),
      missingDocuments: await this.eligibility.missingBaseDocuments(p.id),
      serviceDocumentGaps: await this.eligibility.serviceDocumentGaps(p.id),
      liveLocation: await this.liveLocationStatus(p),
    };
  }

  /**
   * Réception des demandes autour de la position en direct : active si le réglage est activé, le pro en ligne
   * et une position GPS récente reçue (sinon, seules ses zones d'intervention comptent).
   */
  private async liveLocationStatus(p: { availability: string; liveLocationEnabled: boolean; liveRadiusKm: number; locationSource: string | null; lastLocationAt: Date | null }) {
    const maxAge = await this.settings.get('location.liveMaxAgeSec');
    const fresh = p.locationSource === 'GPS' && !!p.lastLocationAt && Date.now() - p.lastLocationAt.getTime() <= maxAge * 1000;
    return {
      enabled: p.liveLocationEnabled, radiusKm: p.liveRadiusKm, source: p.locationSource, lastLocationAt: p.lastLocationAt,
      active: p.liveLocationEnabled && p.availability === 'EN_LIGNE' && fresh,
      maxAgeSec: maxAge,
    };
  }

  async update(u: AuthUser, dto: UpdateProviderDto) {
    const p = await this.profileOf(u);
    const { schedule, ...rest } = dto;
    await this.prisma.providerProfile.update({
      where: { id: p.id },
      data: { ...rest, ...(schedule ? { schedule: schedule as Prisma.InputJsonValue } : {}) },
    });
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
      include: { services: true, serviceAreas: true, ownedVehicles: true, documents: true, company: { include: { serviceAreas: true, documents: true } } },
    });
    const docs = [...p.documents, ...(p.company?.documents ?? [])].filter((d) => d.status !== 'REJECTED' && (!d.expiresAt || d.expiresAt > new Date()));
    const has = (t: DocumentType) => docs.some((d) => d.type === t);
    const required = p.kind === 'INDEPENDENT' ? BASE_REQUIRED_DOCS.INDEPENDENT : [...BASE_REQUIRED_DOCS.MEMBER];
    return {
      identity: !!p.siret || p.kind === 'COMPANY_MEMBER',
      documents: required.every(has),
      missingDocuments: required.filter((t) => !has(t)),
      services: p.services.length > 0,
      areas: p.kind === 'COMPANY_MEMBER' ? (p.company?.serviceAreas.length ?? 0) > 0 : p.serviceAreas.length > 0,
      vehicles: p.kind === 'COMPANY_MEMBER' || p.ownedVehicles.length > 0,
    };
  }

  async submit(u: AuthUser) {
    const p = await this.profileOf(u);
    if (!['BROUILLON', 'COMPLEMENT_REQUIRED', 'REFUSE'].includes(p.verificationStatus)) throw Errors.conflict('ALREADY_SUBMITTED', 'Dossier déjà soumis');
    const c = await this.checklist(p.id);
    // Justificatifs facultatifs au lancement (paramètre admin) : ils ne bloquent pas la soumission, un rappel est affiché
    const docsRequired = await this.eligibility.documentsRequired();
    const missing = Object.entries(c).filter(([k, v]) => k !== 'missingDocuments' && (docsRequired || k !== 'documents') && v === false).map(([k]) => k);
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
    return this.goOnline(p.id, dto);
  }

  /**
   * Mise en ligne, par le professionnel lui-même ou par le responsable de son entreprise.
   * Sans GPS (ordinateur, localisation refusée) : dernière position connue, sinon centre de la zone
   * d'intervention la plus précise — le choix du client se fait sur la zone couverte.
   */
  async goOnline(providerId: string, dto: { lat?: number; lng?: number; vehicleId?: string }) {
    const p = await this.prisma.providerProfile.findUniqueOrThrow({ where: { id: providerId } });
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
    let pos = dto.lat != null && dto.lng != null ? { lat: dto.lat, lng: dto.lng } : p.currentLat != null && p.currentLng != null ? { lat: p.currentLat, lng: p.currentLng } : null;
    // Position transmise par l'appareil : GPS ; dernière position connue : son origine ; sinon centre de zone
    let source: 'GPS' | 'AREA' = dto.lat != null && dto.lng != null ? 'GPS' : p.locationSource ?? 'AREA';
    if (!pos) {
      source = 'AREA';
      const area = await this.prisma.serviceArea.findFirst({ where: { OR: [{ providerId: p.id }, ...(p.companyId ? [{ companyId: p.companyId }] : [])] }, orderBy: { radiusKm: 'asc' } });
      if (!area) throw Errors.invalid('LOCATION_REQUIRED', 'Ajoutez une zone d’intervention ou autorisez la localisation pour passer en ligne');
      pos = { lat: area.centerLat, lng: area.centerLng };
    }
    await this.prisma.providerProfile.updateMany({
      where: { id: p.id, availability: { not: 'OCCUPE' } },
      data: { availability: 'EN_LIGNE', currentLat: pos.lat, currentLng: pos.lng, lastLocationAt: new Date(), locationSource: source },
    });
    return { availability: (await this.prisma.providerProfile.findUniqueOrThrow({ where: { id: p.id } })).availability };
  }

  /** Signal de présence sans position (GPS indisponible) : évite la mise hors ligne automatique. */
  async heartbeat(u: AuthUser) {
    const p = await this.profileOf(u);
    await this.prisma.providerProfile.updateMany({ where: { id: p.id, availability: { not: 'HORS_LIGNE' }, currentLat: { not: null } }, data: { lastLocationAt: new Date() } });
    return { ok: true };
  }

  /**
   * Position GPS périodique du professionnel connecté (tableau de bord ou écran de mission).
   * Sert au matching autour de sa position en direct et, pendant une mission, au suivi par le client.
   * Hors ligne : la position n'est pas conservée.
   */
  async updateLocation(u: AuthUser, dto: { lat: number; lng: number; heading?: number; speed?: number }) {
    const p = await this.profileOf(u);
    const updated = await this.prisma.providerProfile.updateMany({
      where: { id: p.id, availability: { not: 'HORS_LIGNE' } },
      data: { currentLat: dto.lat, currentLng: dto.lng, lastLocationAt: new Date(), locationSource: 'GPS' },
    });
    if (!updated.count) return { ok: true, stored: false, tracking: false };
    const active = await this.tracking.activeRequestOf(p.id);
    const tracked = active ? await this.tracking.record(active, p.id, dto) : null;
    return { ok: true, stored: true, tracking: !!active, ...(tracked?.accepted ? { etaSeconds: tracked.etaSeconds } : {}) };
  }

  /** Réglage de la réception des demandes autour de la position en direct. */
  async setLiveLocation(u: AuthUser, dto: { enabled?: boolean; radiusKm?: number }) {
    const p = await this.profileOf(u);
    const r = await this.prisma.providerProfile.update({
      where: { id: p.id },
      data: { ...(dto.enabled != null ? { liveLocationEnabled: dto.enabled } : {}), ...(dto.radiusKm != null ? { liveRadiusKm: dto.radiusKm } : {}) },
      select: { liveLocationEnabled: true, liveRadiusKm: true },
    });
    return r;
  }

  /**
   * Tableau de bord activité (DEP-008). Le client règle le professionnel directement (espèces) :
   * aucun encaissement, commission ni versement ne transite par la plateforme.
   */
  async earnings(u: AuthUser, from?: Date, to?: Date) {
    const p = await this.profileOf(u);
    const range = { gte: from ?? new Date(Date.now() - 30 * 86_400_000), lte: to ?? new Date() };
    const [missions, active, completed, cash] = await Promise.all([
      this.prisma.serviceRequest.count({ where: { assignedProviderId: p.id, createdAt: range } }),
      this.prisma.serviceRequest.count({ where: { assignedProviderId: p.id, status: { in: ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'] } } }),
      this.prisma.serviceRequest.count({ where: { assignedProviderId: p.id, status: 'COMPLETED', createdAt: range } }),
      this.prisma.intervention.aggregate({ where: { providerId: p.id, completedAt: range, finalPriceCents: { not: null } }, _sum: { finalPriceCents: true }, _avg: { finalPriceCents: true }, _count: true }),
    ]);
    // Devise des montants : celle du pays du professionnel
    const currency = (await this.prisma.country.findUnique({ where: { code: p.countryCode ?? 'FR' }, select: { currency: true } }))?.currency ?? 'EUR';
    return {
      period: range, currency,
      missions, activeMissions: active, completedMissions: completed,
      cashCollectedCents: cash._sum.finalPriceCents ?? 0,
      averagePriceCents: Math.round(cash._avg.finalPriceCents ?? 0),
      platformFeesCents: 0,
      rating: { avg: p.ratingAvg, count: p.ratingCount },
    };
  }

  reviews(u: AuthUser) {
    return this.profileOf(u).then((p) =>
      this.prisma.review.findMany({ where: { providerId: p.id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, overall: true, punctuality: true, professionalism: true, quality: true, communication: true, comment: true, createdAt: true } }),
    );
  }

  async documentsStatus(u: AuthUser) {
    const p = await this.profileOf(u);
    const docs = await this.prisma.providerDocument.findMany({ where: { OR: [{ providerId: p.id }, ...(p.companyId ? [{ companyId: p.companyId }] : [])] }, orderBy: { createdAt: 'desc' } });
    return docs.map((d) => ({ ...d, valid: isDocValid(d) }));
  }
}
