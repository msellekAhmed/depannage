import { isVerified } from '../auth/otp.service';
import { HttpStatus, Injectable } from '@nestjs/common';
import { RequestStatus, Service, Vehicle } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { FilesService } from '../../common/files/files.service';
import { DomainError, Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { suggestServices } from '../../domain/diagnostic';
import { isInServiceRegion } from '../../domain/geo';
import { CountriesService } from '../geo/countries.service';
import { ACTIVE_MISSION, TERMINAL } from '../../domain/request-state-machine';
import { CatalogService } from '../catalog/catalog.service';
import { RoutingService } from '../geo/routing.service';
import { LifecycleService } from '../lifecycle/lifecycle.service';
import { MatchingService } from '../matching/matching.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PricingService } from '../pricing/pricing.service';
import { CancelRequestDto, CreateRequestDto, ProvidersMapDto, RequestOptionsDto } from './requests.dto';
import { TrackingService } from '../tracking/tracking.service';

@Injectable()
export class RequestsService {
  constructor(
    private prisma: PrismaService,
    private routing: RoutingService,
    private pricing: PricingService,
    private matching: MatchingService,
    private lifecycle: LifecycleService,
    private files: FilesService,
    private notifications: NotificationsService,
    private countries: CountriesService,
    private tracking: TrackingService,
  ) {}

  private async vehicleOf(u: AuthUser, vehicleId: string) {
    const v = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, ownerId: u.id, deletedAt: null } });
    if (!v) throw Errors.notFound('Véhicule');
    return v;
  }

  /**
   * Prestations compatibles avec le véhicule, suggérées par le questionnaire, disponibles autour du client,
   * avec l'estimation de prix présentée avant confirmation (CLI-003 étapes 5 à 7, REG-021).
   */
  async options(u: AuthUser, dto: RequestOptionsDto) {
    if (!isInServiceRegion(dto.location)) throw Errors.invalid('LOCATION_OUT_OF_AREA', 'Localisation hors zone de service');
    const vehicle = await this.vehicleOf(u, dto.vehicleId);
    const services = await this.prisma.service.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } });
    const suggested = suggestServices(dto.category, dto.answers ?? {}, vehicle.motorisation);
    const route = dto.destination ? await this.routing.estimate(dto.location, dto.destination) : null;
    const out = [];
    for (const s of services) {
      if (!CatalogService.isCompatible(s, vehicle)) continue;
      const offer = await this.priceFor(s, dto, vehicle, route?.distanceMeters ?? null);
      out.push({
        service: { id: s.id, code: s.code, name: s.name, description: s.description, requiresDestination: s.requiresDestination },
        suggested: suggested.includes(s.code),
        suggestionRank: suggested.indexOf(s.code),
        available: offer.available,
        availableProviders: offer.count,
        coveringProviders: offer.covering,
        bestEtaSeconds: offer.bestEta,
        estimate: offer.estimate,
        needsDestination: s.requiresDestination && !dto.destination,
      });
    }
    out.sort((a, b) => Number(b.available) - Number(a.available) || (a.suggestionRank === -1 ? 99 : a.suggestionRank) - (b.suggestionRank === -1 ? 99 : b.suggestionRank));
    return { route, services: out };
  }

  /**
   * Disponibilité et estimation : fourchette TTC calculée à partir des règles tarifaires administrées.
   * Le prix définitif est annoncé par le dépanneur en acceptant, puis réglé sur place en espèces, sans frais.
   */
  private async priceFor(s: Service, dto: RequestOptionsDto, vehicle: Vehicle, routeMeters: number | null) {
    if (s.requiresDestination && !dto.destination) return { available: false, count: 0, covering: 0, bestEta: null, estimate: null, map: null };
    const subject = {
      lat: dto.location.lat, lng: dto.location.lng, postalCode: dto.location.postalCode, locationType: dto.location.locationType, service: s,
      vehicle, towDistanceKm: routeMeters != null ? routeMeters / 1000 : undefined,
    };
    const est = await this.pricing.estimate({ service: s, postalCode: dto.location.postalCode, countryCode: dto.location.countryCode, locationType: dto.location.locationType, towDistanceKm: subject.towDistanceKm });
    // Disponibilité = dépanneurs en ligne dont la zone couvre le lieu (ceux que le client pourra choisir sur la carte)
    const map = await this.matching.providerMap(subject, est);
    const etas = map.providers.filter((p) => p.selectable && p.etaSeconds != null).map((p) => p.etaSeconds!);
    return {
      available: map.summary.available > 0,
      count: map.summary.available,
      covering: map.providers.length,
      bestEta: etas.length ? Math.min(...etas) : null,
      map,
      estimate: est && {
        currency: est.currency,
        minCents: est.minCents, maxCents: est.maxCents, recommendedCents: est.recommendedCents, regulated: est.regulated,
        priceType: est.priceType, flags: est.flags, paymentMethod: 'CASH' as const, platformFeesCents: 0,
        note: est.regulated
          ? 'Tarif réglementé, à régler directement au dépanneur sur place.'
          : 'Estimation indicative. Le dépanneur annonce son prix en acceptant ; vous le réglez sur place en espèces, sans frais de service.',
      },
    };
  }

  /** Carte : dépanneurs couvrant le lieu, disponibilité et prix approximatif, avant confirmation. */
  async providersMap(u: AuthUser, dto: ProvidersMapDto) {
    if (!isInServiceRegion(dto.location)) throw Errors.invalid('LOCATION_OUT_OF_AREA', 'Localisation hors zone de service');
    const vehicle = await this.vehicleOf(u, dto.vehicleId);
    const service = await this.prisma.service.findUnique({ where: { id: dto.serviceId } });
    if (!service || !service.active || !CatalogService.isCompatible(service, vehicle)) throw Errors.invalid('SERVICE_INCOMPATIBLE', 'Prestation incompatible avec ce véhicule');
    const route = dto.destination ? await this.routing.estimate(dto.location, dto.destination) : null;
    const r = await this.priceFor(service, dto, vehicle, route?.distanceMeters ?? null);
    return { estimate: r.estimate, ...(r.map ?? { providers: [], summary: { available: 0, busy: 0, offline: 0 } }) };
  }

  /** Carte pour une demande en attente d'un nouveau choix (après refus ou absence de réponse). */
  async requestProvidersMap(u: AuthUser, id: string) {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id }, include: { service: true, vehicle: true } });
    if (!r || (r.customerId !== u.id && !isStaff(u))) throw Errors.notFound('Demande');
    const subject = {
      requestId: r.id, lat: r.lat, lng: r.lng, postalCode: r.postalCode, locationType: r.locationType, service: r.service, vehicle: r.vehicle,
      towDistanceKm: r.routeDistanceMeters ? r.routeDistanceMeters / 1000 : undefined,
    };
    const est = await this.pricing.estimate({ service: r.service, postalCode: r.postalCode, countryCode: r.countryCode, locationType: r.locationType, towDistanceKm: subject.towDistanceKm });
    return { estimate: est && { currency: est.currency, minCents: est.minCents, maxCents: est.maxCents, recommendedCents: est.recommendedCents, regulated: est.regulated }, ...(await this.matching.providerMap(subject, est)) };
  }

  /** Le client choisit (ou rechoisit) un dépanneur pour sa demande en attente. */
  async selectProvider(u: AuthUser, id: string, providerId: string) {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!r || r.customerId !== u.id) throw Errors.notFound('Demande');
    if (r.status !== 'SEARCHING' || r.selectedProviderId) throw Errors.conflict('NOT_AWAITING_CHOICE', 'Une réponse de dépanneur est déjà attendue pour cette demande');
    const map = await this.requestProvidersMap(u, id);
    const p = map.providers.find((x) => x.id === providerId);
    if (!p || !p.selectable) throw Errors.invalid('PROVIDER_NOT_AVAILABLE', p?.alreadyContacted ? 'Ce dépanneur a déjà été sollicité pour cette demande' : 'Ce dépanneur n’est pas disponible actuellement');
    const res = await this.prisma.serviceRequest.updateMany({
      where: { id, status: 'SEARCHING', selectedProviderId: null },
      data: { clientSelection: true, selectedProviderId: providerId, searchStartedAt: new Date() },
    });
    if (res.count !== 1) throw Errors.conflict('NOT_AWAITING_CHOICE', 'Une réponse de dépanneur est déjà attendue pour cette demande');
    await this.lifecycle.event(null, id, 'selection.chosen', { type: 'CUSTOMER', userId: u.id }, { providerId });
    await this.matching.dispatch(id);
    return { ok: true };
  }

  /** Le client laisse la plateforme choisir le dépanneur (attribution automatique). */
  async autoDispatch(u: AuthUser, id: string) {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!r || r.customerId !== u.id) throw Errors.notFound('Demande');
    const res = await this.prisma.serviceRequest.updateMany({
      where: { id, status: 'SEARCHING', selectedProviderId: null },
      data: { clientSelection: false, searchRound: 0, searchStartedAt: new Date() },
    });
    if (res.count !== 1) throw Errors.conflict('NOT_AWAITING_CHOICE', 'Une réponse de dépanneur est déjà attendue pour cette demande');
    await this.lifecycle.event(null, id, 'selection.auto', { type: 'CUSTOMER', userId: u.id }, {});
    await this.matching.dispatch(id);
    return { ok: true };
  }

  async uploadPhoto(u: AuthUser, file: Express.Multer.File | undefined) {
    if (!file) throw Errors.invalid('FILE_REQUIRED', 'Fichier requis');
    const f = await this.files.store(u.id, 'REQUEST_PHOTO', file.buffer);
    return { id: f.id, mimeType: f.mimeType, sizeBytes: f.sizeBytes };
  }

  /** Confirmation de la demande (CLI-003 étape 8, REG-001→004). */
  async create(u: AuthUser, dto: CreateRequestDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!isVerified(user)) throw new DomainError('PHONE_NOT_VERIFIED', 'Vérifiez votre compte avant de commander', HttpStatus.FORBIDDEN);
    const active = await this.prisma.serviceRequest.findFirst({ where: { customerId: u.id, status: { notIn: [...TERMINAL, 'DISPUTED'] as RequestStatus[] } } });
    if (active) throw Errors.conflict('ACTIVE_REQUEST_EXISTS', `Une demande est déjà en cours (${active.reference})`, { requestId: active.id });
    const service = await this.prisma.service.findUnique({ where: { id: dto.serviceId } });
    if (!service || !service.active) throw Errors.invalid('SERVICE_UNAVAILABLE', 'Prestation indisponible');
    if (service.requiresDestination && !dto.destination) throw Errors.invalid('DESTINATION_REQUIRED', 'Destination obligatoire pour un remorquage');
    const country = await this.countries.require(dto.location.countryCode);
    const options = await this.options(u, dto);
    const opt = options.services.find((s) => s.service.id === dto.serviceId);
    if (!opt) throw Errors.invalid('SERVICE_INCOMPATIBLE', 'Prestation incompatible avec ce véhicule');
    if (!opt.available) throw Errors.invalid('NO_PROVIDER_AVAILABLE', 'Aucun professionnel disponible pour cette prestation actuellement');
    if (dto.providerId) {
      const chosen = (await this.providersMap(u, { ...dto, serviceId: dto.serviceId })).providers.find((p) => p.id === dto.providerId);
      if (!chosen?.selectable) throw Errors.invalid('PROVIDER_NOT_AVAILABLE', 'Ce dépanneur n’est plus disponible, choisissez-en un autre sur la carte');
    }
    if (dto.displayedEstimateMaxCents != null && (opt.estimate?.maxCents ?? 0) !== dto.displayedEstimateMaxCents) {
      throw new DomainError('PRICE_CHANGED', 'L’estimation a été mise à jour, veuillez la confirmer à nouveau', HttpStatus.CONFLICT, { estimate: opt.estimate });
    }
    if (dto.photoIds?.length) {
      const owned = await this.prisma.storedFile.count({ where: { id: { in: dto.photoIds }, ownerId: u.id, purpose: 'REQUEST_PHOTO', requestId: null } });
      if (owned !== dto.photoIds.length) throw Errors.invalid('PHOTO_INVALID', 'Photo invalide');
    }
    const reference = `DEP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const estimate = opt.estimate;

    return this.lifecycle.inTx(async (tx, after) => {
      const req = await tx.serviceRequest.create({
        data: {
          reference, customerId: u.id, vehicleId: dto.vehicleId, serviceId: service.id, category: dto.category,
          diagnosticAnswers: (dto.answers ?? {}) as never, description: dto.description, accessNotes: dto.accessNotes, dangerReported: !!dto.dangerReported,
          locationType: dto.location.locationType, vehicleAccessible: dto.location.vehicleAccessible,
          lat: dto.location.lat, lng: dto.location.lng, address: dto.location.address, city: dto.location.city, postalCode: dto.location.postalCode, addressComplement: dto.location.complement,
          countryCode: country.code, currency: country.currency,
          destinationType: dto.destination?.type, destLat: dto.destination?.lat, destLng: dto.destination?.lng, destAddress: dto.destination?.address,
          routeDistanceMeters: options.route?.distanceMeters, status: 'PENDING',
          estimateMinCents: estimate?.minCents, estimateMaxCents: estimate?.maxCents, recommendedPriceCents: estimate?.recommendedCents,
          clientSelection: !!dto.providerId, selectedProviderId: dto.providerId ?? null,
        },
      });
      await tx.interventionEvent.create({ data: { requestId: req.id, type: 'request.created', toStatus: 'PENDING', actorId: u.id, actorRole: 'CUSTOMER', payload: { serviceCode: service.code, selectedProviderId: dto.providerId ?? null, estimateMinCents: estimate?.minCents ?? null, estimateMaxCents: estimate?.maxCents ?? null } } });
      if (dto.photoIds?.length) await tx.storedFile.updateMany({ where: { id: { in: dto.photoIds } }, data: { requestId: req.id } });
      await this.matching.startSearch(tx, after, req.id);
      return { id: req.id, reference: req.reference, status: 'SEARCHING' };
    });
  }

  /** Contrôle d'accès à une demande (client, pro assigné, responsable d'entreprise, staff). */
  async assertAccess(u: AuthUser, requestId: string) {
    const r = await this.prisma.serviceRequest.findUnique({ where: { id: requestId }, include: { intervention: { select: { companyId: true } } } });
    if (!r) throw Errors.notFound('Demande');
    const ok = r.customerId === u.id || (!!u.providerId && r.assignedProviderId === u.providerId) || isStaff(u)
      || (!!u.companyId && r.intervention?.companyId === u.companyId && (u.companyRole === 'OWNER' || u.companyRole === 'MANAGER'));
    if (!ok) throw Errors.notFound('Demande');
    return r;
  }

  async list(u: AuthUser, scope: 'active' | 'completed' | 'cancelled' | 'all' = 'all') {
    const statusFilter: Record<string, RequestStatus[] | undefined> = {
      active: ['PENDING', 'SEARCHING', 'OFFERED', ...ACTIVE_MISSION, 'DISPUTED'],
      completed: ['COMPLETED'],
      cancelled: ['CANCELLED', 'FAILED'],
      all: undefined,
    };
    return this.prisma.serviceRequest.findMany({
      where: { customerId: u.id, ...(statusFilter[scope] ? { status: { in: statusFilter[scope] } } : {}) },
      include: { service: { select: { name: true, code: true } }, vehicle: { select: { brand: true, model: true, plate: true } }, quotes: { where: { status: 'ACCEPTED' }, select: { totalTtcCents: true } }, intervention: { select: { finalPriceCents: true } } },
      orderBy: { createdAt: 'desc' }, take: 100,
    });
  }

  async detail(u: AuthUser, id: string) {
    await this.assertAccess(u, id);
    const r = await this.prisma.serviceRequest.findUniqueOrThrow({
      where: { id },
      include: {
        service: true, vehicle: true, photos: { select: { id: true, mimeType: true } },
        intervention: { include: { providerVehicle: { select: { type: true, plate: true, brand: true, model: true } } } },
        quotes: { include: { items: true }, orderBy: { version: 'asc' } },
        review: true,
      },
    });
    let provider = null;
    if (r.assignedProviderId) {
      const p = await this.prisma.providerProfile.findUniqueOrThrow({
        where: { id: r.assignedProviderId },
        include: { user: { select: { firstName: true, lastName: true, avatarFileId: true } }, company: { select: { tradeName: true, legalName: true } } },
      });
      provider = {
        id: p.id, firstName: p.user.firstName, lastName: p.user.lastName.charAt(0) + '.', avatarFileId: p.user.avatarFileId,
        company: p.company?.tradeName ?? p.company?.legalName ?? null, ratingAvg: p.ratingAvg, ratingCount: p.ratingCount,
      };
    }
    let selection = null;
    if (r.clientSelection && ['SEARCHING', 'OFFERED'].includes(r.status)) {
      const sp = r.selectedProviderId
        ? await this.prisma.providerProfile.findUnique({ where: { id: r.selectedProviderId }, include: { user: { select: { firstName: true, lastName: true } }, company: { select: { tradeName: true, legalName: true } } } })
        : null;
      const pending = await this.prisma.missionOffer.findFirst({ where: { requestId: id, status: 'PENDING' }, select: { expiresAt: true } });
      const declined = await this.prisma.missionOffer.count({ where: { requestId: id, status: { in: ['REJECTED', 'EXPIRED'] } } });
      selection = {
        awaitingChoice: r.status === 'SEARCHING' && !r.selectedProviderId,
        provider: sp && { id: sp.id, name: `${sp.user.firstName} ${sp.user.lastName.charAt(0)}.`, company: sp.company?.tradeName ?? sp.company?.legalName ?? null, ratingAvg: sp.ratingAvg, ratingCount: sp.ratingCount },
        responseExpiresAt: pending?.expiresAt ?? null,
        declinedCount: declined,
      };
    }
    // Position du dépanneur et trajet parcouru, uniquement après acceptation de la mission
    const tracking = await this.tracking.current(r);
    const trail = tracking ? await this.tracking.trail(r) : [];
    const agreed = r.quotes.filter((q) => q.status === 'ACCEPTED').at(-1) ?? null;
    return {
      ...r, provider, tracking, trail, selection,
      // Règlement en espèces au dépanneur, sans frais de plateforme
      payment: { method: 'CASH', platformFeesCents: 0, agreedPriceCents: agreed?.totalTtcCents ?? null, finalPriceCents: r.intervention?.finalPriceCents ?? null },
      // Annulation gratuite tant que l'intervention n'a pas commencé
      cancellationPreview: { feeCents: 0, allowed: ['PENDING', 'SEARCHING', 'OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL'].includes(r.status) },
    };
  }

  async events(u: AuthUser, id: string) {
    await this.assertAccess(u, id);
    return this.prisma.interventionEvent.findMany({ where: { requestId: id }, orderBy: { createdAt: 'asc' } });
  }

  async offers(u: AuthUser, id: string) {
    const r = await this.assertAccess(u, id);
    const offers = await this.prisma.missionOffer.findMany({ where: { requestId: id }, orderBy: { createdAt: 'asc' } });
    if (isStaff(u)) return offers;
    // Le client voit l'avancement de la recherche sans l'identité des professionnels sollicités
    return { requestStatus: r.status, contacted: offers.length, round: r.searchRound, radiusKm: r.searchRadiusKm };
  }

  async cancel(u: AuthUser, id: string, dto: CancelRequestDto) {
    const r = await this.assertAccess(u, id);
    const staff = isStaff(u) && r.customerId !== u.id;
    if (!staff && r.customerId !== u.id) throw Errors.forbidden();
    return this.lifecycle.inTx(async (tx, after) => {
      await this.matching.cancelPendingOffers(tx, id);
      await this.lifecycle.transition(tx, after, id, 'CANCELLED', { type: staff ? 'ADMIN' : 'CUSTOMER', userId: u.id }, {
        type: staff ? 'admin.cancelled' : 'request.cancelled',
        payload: { reason: dto.reason, previousStatus: r.status },
        data: { cancelledAt: new Date(), cancelledBy: u.id, cancellationReason: dto.reason },
      });
      if (r.assignedProviderId) {
        await tx.providerProfile.updateMany({ where: { id: r.assignedProviderId, availability: 'OCCUPE' }, data: { availability: 'EN_LIGNE' } });
        const p = await tx.providerProfile.findUniqueOrThrow({ where: { id: r.assignedProviderId } });
        after(() => this.notifications.notify(p.userId, 'MISSION_CANCELLED', 'Mission annulée', `La mission ${r.reference} a été annulée par ${staff ? 'le support' : 'le client'}.`, { requestId: id }));
      }
      return { status: 'CANCELLED', cancellationFeeCents: 0 };
    });
  }

  async file(u: AuthUser, fileId: string) {
    const f = await this.prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!f) throw Errors.notFound('Fichier');
    let allowed = f.ownerId === u.id || isStaff(u);
    if (!allowed && f.requestId) {
      const r = await this.prisma.serviceRequest.findUnique({ where: { id: f.requestId } });
      // Un pro sollicité peut voir les photos de la panne ; seul le pro assigné voit le reste
      const offered = u.providerId ? await this.prisma.missionOffer.findFirst({ where: { requestId: f.requestId, providerId: u.providerId } }) : null;
      allowed = !!r && (r.customerId === u.id || (!!u.providerId && r.assignedProviderId === u.providerId) || (!!offered && f.purpose === 'REQUEST_PHOTO'));
    }
    if (!allowed) throw Errors.notFound('Fichier');
    return { file: f, data: await this.files.read(f.storageKey) };
  }
}
