import { HttpStatus, Injectable } from '@nestjs/common';
import { RequestStatus, Service, Vehicle } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { FilesService } from '../../common/files/files.service';
import { DomainError, Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { SettingsService } from '../../common/settings/settings.service';
import { suggestServices } from '../../domain/diagnostic';
import { isValidFrenchishCoordinate } from '../../domain/geo';
import { ACTIVE_MISSION, TERMINAL } from '../../domain/request-state-machine';
import { CatalogService } from '../catalog/catalog.service';
import { RoutingService } from '../geo/routing.service';
import { LifecycleService } from '../lifecycle/lifecycle.service';
import { MatchingService } from '../matching/matching.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PricingService } from '../pricing/pricing.service';
import { QuotesService } from '../quotes/quotes.service';
import { CancelRequestDto, CreateRequestDto, RequestOptionsDto } from './requests.dto';

@Injectable()
export class RequestsService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private settings: SettingsService,
    private routing: RoutingService,
    private pricing: PricingService,
    private matching: MatchingService,
    private quotes: QuotesService,
    private lifecycle: LifecycleService,
    private files: FilesService,
    private notifications: NotificationsService,
  ) {}

  private async vehicleOf(u: AuthUser, vehicleId: string) {
    const v = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, ownerId: u.id, deletedAt: null } });
    if (!v) throw Errors.notFound('Véhicule');
    return v;
  }

  /**
   * Prestations compatibles avec le véhicule, suggérées par le questionnaire, disponibles autour du client,
   * avec le prix TTC présenté avant confirmation (CLI-003 étapes 5 à 7, REG-021).
   */
  async options(u: AuthUser, dto: RequestOptionsDto) {
    if (!isValidFrenchishCoordinate(dto.location)) throw Errors.invalid('LOCATION_OUT_OF_AREA', 'Localisation hors zone de service');
    const vehicle = await this.vehicleOf(u, dto.vehicleId);
    const services = await this.prisma.service.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } });
    const suggested = suggestServices(dto.category, dto.answers ?? {}, vehicle.motorisation);
    const route = dto.destination ? await this.routing.estimate(dto.location, dto.destination) : null;
    const maxRadius = Math.max(await this.settings.get('matching.initialRadiusKm'), ...((await this.settings.get('matching.radiusStepsKm')) as readonly number[]));
    const out = [];
    for (const s of services) {
      if (!CatalogService.isCompatible(s, vehicle)) continue;
      const offer = await this.priceFor(s, dto, vehicle, route?.distanceMeters ?? null, maxRadius);
      out.push({
        service: { id: s.id, code: s.code, name: s.name, description: s.description, requiresDestination: s.requiresDestination },
        suggested: suggested.includes(s.code),
        suggestionRank: suggested.indexOf(s.code),
        available: offer.available,
        availableProviders: offer.count,
        bestEtaSeconds: offer.bestEta,
        quote: offer.quote,
        needsDestination: s.requiresDestination && !dto.destination,
      });
    }
    out.sort((a, b) => Number(b.available) - Number(a.available) || (a.suggestionRank === -1 ? 99 : a.suggestionRank) - (b.suggestionRank === -1 ? 99 : b.suggestionRank));
    return { route, services: out };
  }

  /**
   * Prix présenté = prix maximum garanti : max(référence plateforme, meilleur prix des pros disponibles),
   * borné par le plafond. Les pros dont la grille dépasse ce prix ne seront pas sollicités.
   */
  private async priceFor(s: Service, dto: RequestOptionsDto, vehicle: Vehicle, routeMeters: number | null, maxRadius: number) {
    if (s.requiresDestination && !dto.destination) return { available: false, count: 0, bestEta: null, quote: null };
    const subject = {
      lat: dto.location.lat, lng: dto.location.lng, postalCode: dto.location.postalCode, locationType: dto.location.locationType, service: s,
      vehicle, towDistanceKm: routeMeters != null ? routeMeters / 1000 : undefined,
    };
    const candidates = await this.matching.eligibleCandidates(subject, maxRadius);
    if (!candidates.length) return { available: false, count: 0, bestEta: null, quote: null };
    const rule = await this.pricing.platformRule(s.id, dto.location.postalCode);
    const ref = rule ? this.pricing.quote({ service: s, postalCode: dto.location.postalCode, locationType: dto.location.locationType, towDistanceKm: subject.towDistanceKm }, rule, null) : null;
    const cheapest = candidates.reduce((m, c) => (c.quote.totalTtcCents < m.quote.totalTtcCents ? c : m));
    const chosen = ref && ref.totalTtcCents >= cheapest.quote.totalTtcCents ? ref : cheapest.quote;
    const eligibleAtPrice = candidates.filter((c) => c.quote.totalTtcCents <= chosen.totalTtcCents);
    return {
      available: true,
      count: eligibleAtPrice.length,
      bestEta: Math.min(...eligibleAtPrice.map((c) => c.etaSeconds)),
      quote: {
        priceType: chosen.priceType,
        priceTypeLabel: chosen.priceType === 'FIXED' ? 'Prix ferme' : 'Prix estimatif, soumis à diagnostic sur place',
        isMaximum: true,
        items: chosen.items, subtotalHtCents: chosen.subtotalHtCents, vatCents: chosen.vatCents, totalTtcCents: chosen.totalTtcCents,
        flags: chosen.flags,
      },
    };
  }

  async uploadPhoto(u: AuthUser, file: Express.Multer.File | undefined) {
    if (!file) throw Errors.invalid('FILE_REQUIRED', 'Fichier requis');
    const f = await this.files.store(u.id, 'REQUEST_PHOTO', file.buffer);
    return { id: f.id, mimeType: f.mimeType, sizeBytes: f.sizeBytes };
  }

  /** Confirmation de la demande (CLI-003 étape 8, REG-001→004). */
  async create(u: AuthUser, dto: CreateRequestDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!user.phoneVerifiedAt) throw new DomainError('PHONE_NOT_VERIFIED', 'Vérifiez votre numéro de téléphone avant de commander', HttpStatus.FORBIDDEN);
    const active = await this.prisma.serviceRequest.findFirst({ where: { customerId: u.id, status: { notIn: [...TERMINAL, 'COMPLETED', 'PAYMENT_PENDING', 'DISPUTED'] as RequestStatus[] } } });
    if (active) throw Errors.conflict('ACTIVE_REQUEST_EXISTS', `Une demande est déjà en cours (${active.reference})`, { requestId: active.id });
    const service = await this.prisma.service.findUnique({ where: { id: dto.serviceId } });
    if (!service || !service.active) throw Errors.invalid('SERVICE_UNAVAILABLE', 'Prestation indisponible');
    if (service.requiresDestination && !dto.destination) throw Errors.invalid('DESTINATION_REQUIRED', 'Destination obligatoire pour un remorquage');
    const options = await this.options(u, dto);
    const opt = options.services.find((s) => s.service.id === dto.serviceId);
    if (!opt) throw Errors.invalid('SERVICE_INCOMPATIBLE', 'Prestation incompatible avec ce véhicule');
    if (!opt.available || !opt.quote) throw Errors.invalid('NO_PROVIDER_AVAILABLE', 'Aucun professionnel disponible pour cette prestation actuellement');
    if (opt.quote.totalTtcCents !== dto.displayedTotalCents) {
      throw new DomainError('PRICE_CHANGED', 'Le prix a été mis à jour, veuillez le confirmer à nouveau', HttpStatus.CONFLICT, { quote: opt.quote });
    }
    if (dto.photoIds?.length) {
      const owned = await this.prisma.storedFile.count({ where: { id: { in: dto.photoIds }, ownerId: u.id, purpose: 'REQUEST_PHOTO', requestId: null } });
      if (owned !== dto.photoIds.length) throw Errors.invalid('PHOTO_INVALID', 'Photo invalide');
    }
    const reference = `DEP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
    const quote = opt.quote;

    return this.lifecycle.inTx(async (tx, after) => {
      const req = await tx.serviceRequest.create({
        data: {
          reference, customerId: u.id, vehicleId: dto.vehicleId, serviceId: service.id, category: dto.category,
          diagnosticAnswers: (dto.answers ?? {}) as never, description: dto.description, accessNotes: dto.accessNotes, dangerReported: !!dto.dangerReported,
          locationType: dto.location.locationType, vehicleAccessible: dto.location.vehicleAccessible,
          lat: dto.location.lat, lng: dto.location.lng, address: dto.location.address, city: dto.location.city, postalCode: dto.location.postalCode, addressComplement: dto.location.complement,
          destinationType: dto.destination?.type, destLat: dto.destination?.lat, destLng: dto.destination?.lng, destAddress: dto.destination?.address,
          routeDistanceMeters: options.route?.distanceMeters, status: 'PENDING',
        },
      });
      await tx.interventionEvent.create({ data: { requestId: req.id, type: 'request.created', toStatus: 'PENDING', actorId: u.id, actorRole: 'CUSTOMER', payload: { serviceCode: service.code, totalTtcCents: quote.totalTtcCents } } });
      if (dto.photoIds?.length) await tx.storedFile.updateMany({ where: { id: { in: dto.photoIds } }, data: { requestId: req.id } });
      await this.quotes.create(tx, req.id, 'INITIAL', 'ACCEPTED', { ...quote, ...this.split(quote.items) }, { reason: 'Devis confirmé par le client (prix maximum)', proposedById: u.id });
      await this.matching.startSearch(tx, after, req.id);
      return { id: req.id, reference: req.reference, status: 'SEARCHING' };
    });
  }

  private split(items: Array<{ totalHtCents: number; vatRateBps: number; platformFee: boolean }>) {
    const r = { providerHtCents: 0, providerVatCents: 0, platformFeeHtCents: 0, platformFeeVatCents: 0 };
    for (const i of items) {
      const v = Math.round((i.totalHtCents * i.vatRateBps) / 10_000);
      if (i.platformFee) { r.platformFeeHtCents += i.totalHtCents; r.platformFeeVatCents += v; }
      else { r.providerHtCents += i.totalHtCents; r.providerVatCents += v; }
    }
    return r;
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
      active: ['PENDING', 'SEARCHING', 'OFFERED', ...ACTIVE_MISSION, 'COMPLETED', 'PAYMENT_PENDING', 'DISPUTED'],
      completed: ['PAID'],
      cancelled: ['CANCELLED', 'FAILED'],
      all: undefined,
    };
    return this.prisma.serviceRequest.findMany({
      where: { customerId: u.id, ...(statusFilter[scope] ? { status: { in: statusFilter[scope] } } : {}) },
      include: { service: { select: { name: true, code: true } }, vehicle: { select: { brand: true, model: true, plate: true } }, quotes: { where: { status: 'ACCEPTED' }, select: { totalTtcCents: true } } },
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
        payments: { select: { id: true, amountCents: true, currency: true, status: true, paidAt: true, refundedCents: true } },
        invoices: { select: { id: true, number: true, kind: true, totalTtcCents: true, issuedAt: true } },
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
    const tracking = await this.redis.getJson<{ lat: number; lng: number; at: string; etaSeconds?: number }>(`track:${id}`);
    const cancellationFeeCents = await this.cancellationFee(r.status);
    // Le client ne voit que ses factures et avoirs ; la facture de commission concerne le professionnel (REG-036)
    const invoices = r.customerId === u.id && !isStaff(u) ? r.invoices.filter((i) => i.kind !== 'COMMISSION') : r.invoices;
    return { ...r, invoices, provider, tracking, cancellationPreview: { feeCents: cancellationFeeCents, allowed: ['PENDING', 'SEARCHING', 'OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL'].includes(r.status) } };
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

  /** Frais d'annulation selon l'avancement (REG-033/047) — communiqués avant confirmation. */
  async cancellationFee(status: RequestStatus): Promise<number> {
    if (['DRAFT', 'PENDING', 'SEARCHING', 'OFFERED', 'ACCEPTED'].includes(status)) return 0;
    if (status === 'EN_ROUTE') return this.settings.get('cancellation.feeCents');
    return this.settings.get('cancellation.feeAfterArrivalCents');
  }

  async cancel(u: AuthUser, id: string, dto: CancelRequestDto) {
    const r = await this.assertAccess(u, id);
    const staff = isStaff(u) && r.customerId !== u.id;
    if (!staff && r.customerId !== u.id) throw Errors.forbidden();
    const fee = staff ? 0 : await this.cancellationFee(r.status);
    if (fee > 0 && !dto.acceptFee) throw new DomainError('CANCELLATION_FEE_NOT_ACCEPTED', 'Des frais d’annulation s’appliquent', HttpStatus.CONFLICT, { feeCents: fee });
    return this.lifecycle.inTx(async (tx, after) => {
      await this.matching.cancelPendingOffers(tx, id);
      await this.lifecycle.transition(tx, after, id, 'CANCELLED', { type: staff ? 'ADMIN' : 'CUSTOMER', userId: u.id }, {
        type: staff ? 'admin.cancelled' : 'request.cancelled',
        payload: { reason: dto.reason, feeCents: fee, previousStatus: r.status },
        data: { cancelledAt: new Date(), cancelledBy: u.id, cancellationReason: dto.reason, cancellationFeeCents: fee },
      });
      if (r.assignedProviderId) {
        await tx.providerProfile.updateMany({ where: { id: r.assignedProviderId, availability: 'OCCUPE' }, data: { availability: 'EN_LIGNE' } });
        const p = await tx.providerProfile.findUniqueOrThrow({ where: { id: r.assignedProviderId } });
        after(() => this.notifications.notify(p.userId, 'MISSION_CANCELLED', 'Mission annulée', `La mission ${r.reference} a été annulée. ${fee > 0 ? 'Des frais d’annulation sont facturés au client.' : ''}`, { requestId: id }));
      }
      return { status: 'CANCELLED', cancellationFeeCents: fee };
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
