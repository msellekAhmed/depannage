import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { LocationType, Prisma, ProviderProfile, ProviderVehicle, Service, ServiceRequest, Vehicle } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user';
import { DomainError, Errors } from '../../common/http/errors';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { SettingsService } from '../../common/settings/settings.service';
import { rankCandidates } from '../../domain/matching-score';
import { RoutingService } from '../geo/routing.service';
import { LifecycleService } from '../lifecycle/lifecycle.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PricingService } from '../pricing/pricing.service';
import { EligibilityService, missingDocuments } from '../providers/eligibility.service';
import { RealtimeService } from '../realtime/realtime.service';
import { QuotesService } from '../quotes/quotes.service';

export interface SearchSubject {
  requestId?: string | null;
  lat: number;
  lng: number;
  postalCode?: string | null;
  locationType: LocationType;
  service: Service;
  vehicle: Pick<Vehicle, 'type' | 'motorisation'>;
  towDistanceKm?: number;
}

export interface EligibleCandidate {
  provider: ProviderProfile & { activeVehicle: ProviderVehicle };
  etaSeconds: number;
  roadDistanceMeters: number;
  score: number;
}

type RequestWithRefs = ServiceRequest & { service: Service; vehicle: Vehicle };

/**
 * Moteur d'attribution séquentiel (CLI-004) :
 *  1. candidats compatibles dans le rayon courant (PostGIS + règles REG-005/011→016),
 *  2. classement (ETA routier, note, fiabilité, adéquation technique),
 *  3. proposition au premier, délai de réponse, passage au suivant, élargissement progressif,
 *  4. information du client si personne ne répond (REG-009).
 * Une seule proposition PENDING par demande (index unique partiel) et acceptation atomique (REG-006).
 */
@Injectable()
export class MatchingService {
  private readonly logger = new Logger('Matching');

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private settings: SettingsService,
    private routing: RoutingService,
    private pricing: PricingService,
    private eligibility: EligibilityService,
    private lifecycle: LifecycleService,
    private notifications: NotificationsService,
    private rt: RealtimeService,
    private quotes: QuotesService,
  ) {}

  // ───────────── Recherche des candidats ─────────────

  async candidateIds(s: SearchSubject, radiusKm: number): Promise<string[]> {
    const point = Prisma.sql`ST_SetSRID(ST_MakePoint(${s.lng}, ${s.lat}), 4326)::geography`;
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT p.id FROM provider_profiles p
      JOIN users u ON u.id = p."userId" AND u."deletedAt" IS NULL
      JOIN provider_vehicles v ON v.id = p."activeVehicleId" AND v.active = true
      LEFT JOIN companies c ON c.id = p."companyId"
      WHERE p.availability = 'EN_LIGNE'
        AND p."verificationStatus" = 'APPROUVE'
        AND (p."companyId" IS NULL OR (p."authorizedByCompany" = true AND c."verificationStatus" = 'APPROUVE'
             AND EXISTS (SELECT 1 FROM company_members cm WHERE cm."companyId" = p."companyId" AND cm."userId" = p."userId" AND cm.active)))
        AND p."currentLat" IS NOT NULL AND p."lastLocationAt" > now() - interval '10 minutes'
        AND ST_DWithin(ST_SetSRID(ST_MakePoint(p."currentLng", p."currentLat"), 4326)::geography, ${point}, ${radiusKm * 1000})
        AND EXISTS (SELECT 1 FROM provider_services ps WHERE ps."providerId" = p.id AND ps."serviceId" = ${s.service.id}::uuid AND ps.active)
        AND v.equipment::text[] @> ${s.service.requiredEquipment as string[]}::text[]
        AND (cardinality(v."supportedVehicleTypes") = 0 OR ${s.vehicle.type}::"VehicleType" = ANY(v."supportedVehicleTypes"))
        AND EXISTS (
          SELECT 1 FROM service_areas sa
          WHERE (sa."providerId" = p.id OR (p."companyId" IS NOT NULL AND sa."companyId" = p."companyId"))
            AND ST_DWithin(ST_SetSRID(ST_MakePoint(sa."centerLng", sa."centerLat"), 4326)::geography, ${point}, sa."radiusKm" * 1000)
            AND (${s.locationType !== 'HIGHWAY'} OR sa."allowsHighway"))
        AND (${s.requestId ?? null}::uuid IS NULL OR NOT EXISTS (
          SELECT 1 FROM mission_offers mo WHERE mo."requestId" = ${s.requestId ?? null}::uuid AND mo."providerId" = p.id))
      ORDER BY ST_Distance(ST_SetSRID(ST_MakePoint(p."currentLng", p."currentLat"), 4326)::geography, ${point})
      LIMIT 40`;
    return rows.map((r) => r.id);
  }

  /** Candidats éligibles (documents) avec ETA routier et score, triés. Le prix n'intervient pas : chaque pro fixe le sien. */
  async eligibleCandidates(s: SearchSubject, radiusKm: number): Promise<EligibleCandidate[]> {
    const ids = await this.candidateIds(s, radiusKm);
    if (!ids.length) return [];
    const providers = (await this.prisma.providerProfile.findMany({ where: { id: { in: ids } }, include: { activeVehicle: true } })) as Array<ProviderProfile & { activeVehicle: ProviderVehicle }>;
    const docs = await this.eligibility.docsFor(providers);
    const priced = providers
      .filter((p) => !missingDocuments(p, docs, s.service.requiredDocuments, { locationType: s.locationType }).length)
      .map((p) => ({ provider: p }));
    if (!priced.length) return [];
    const routes = await this.routing.matrix(priced.map((x) => ({ lat: x.provider.currentLat!, lng: x.provider.currentLng! })), { lat: s.lat, lng: s.lng });
    const weights = await this.settings.get('matching.weights');
    const ranked = rankCandidates(
      priced.map((x, i) => ({
        providerId: x.provider.id,
        etaSeconds: routes[i].durationSeconds,
        roadDistanceMeters: routes[i].distanceMeters,
        ratingAvg: x.provider.ratingAvg, ratingCount: x.provider.ratingCount,
        offersReceived: x.provider.offersReceived, offersAccepted: x.provider.offersAccepted,
        missionsCompleted: x.provider.missionsCompleted, missionsFailed: x.provider.missionsFailed,
        technicalFit: this.technicalFit(x.provider.activeVehicle, s.service),
      })),
      weights,
    );
    return ranked.map((r) => {
      const x = priced.find((p) => p.provider.id === r.providerId)!;
      return { provider: x.provider, etaSeconds: r.etaSeconds, roadDistanceMeters: r.roadDistanceMeters, score: r.score };
    });
  }

  private technicalFit(v: ProviderVehicle, s: Service): number {
    const extra = v.equipment.filter((e) => !s.requiredEquipment.includes(e)).length;
    const towBonus = s.requiresDestination && (v.type === 'FLATBED_TRUCK') ? 0.5 : 0;
    return Math.min(1, extra / 6 + towBonus);
  }

  // ───────────── Distribution séquentielle ─────────────

  async startSearch(tx: Tx, after: (fn: () => unknown) => void, requestId: string) {
    const initial = await this.settings.get('matching.initialRadiusKm');
    await this.lifecycle.transition(tx, after, requestId, 'SEARCHING', { type: 'SYSTEM' }, {
      type: 'search.started', data: { searchStartedAt: new Date(), searchRound: 0, searchRadiusKm: initial },
    });
    after(() => this.dispatch(requestId));
  }

  /** Propose la demande au meilleur candidat suivant. Idempotent et protégé par un verrou distribué. */
  async dispatch(requestId: string): Promise<void> {
    await this.redis.withLock(`dispatch:${requestId}`, 15_000, async () => {
      const req = (await this.prisma.serviceRequest.findUnique({ where: { id: requestId }, include: { service: true, vehicle: true } })) as RequestWithRefs | null;
      if (!req || req.status !== 'SEARCHING') return;
      const [initial, steps, maxDuration, timeoutSec] = await Promise.all([
        this.settings.get('matching.initialRadiusKm'),
        this.settings.get('matching.radiusStepsKm'),
        this.settings.get('matching.maxSearchDurationSec'),
        this.settings.get('matching.offerTimeoutSec'),
      ]);
      if (req.searchStartedAt && Date.now() - req.searchStartedAt.getTime() > maxDuration * 1000) return this.noProvider(req, 'TIMEOUT');
      const radii = [initial, ...(steps as readonly number[])];
      const subject: SearchSubject = {
        requestId: req.id, lat: req.lat, lng: req.lng, postalCode: req.postalCode, locationType: req.locationType, service: req.service, vehicle: req.vehicle,
        towDistanceKm: req.routeDistanceMeters ? req.routeDistanceMeters / 1000 : undefined,
      };
      let round = req.searchRound;
      let candidates: EligibleCandidate[] = [];
      while (round < radii.length) {
        candidates = await this.eligibleCandidates(subject, radii[round]);
        if (candidates.length) break;
        round++;
      }
      if (!candidates.length) return this.noProvider(req, 'NO_CANDIDATE');
      if (round !== req.searchRound) {
        await this.prisma.serviceRequest.update({ where: { id: req.id }, data: { searchRound: round, searchRadiusKm: radii[round] } });
        await this.lifecycle.event(null, req.id, 'search.radius_expanded', { type: 'SYSTEM' }, { round, radiusKm: radii[round] });
      }
      await this.offerTo(req, candidates[0], round, timeoutSec);
    });
  }

  private async offerTo(req: RequestWithRefs, c: EligibleCandidate, round: number, timeoutSec: number) {
    const expiresAt = new Date(Date.now() + timeoutSec * 1000);
    try {
      await this.lifecycle.inTx(async (tx, after) => {
        const offer = await tx.missionOffer.create({
          data: {
            requestId: req.id, providerId: c.provider.id, round, rank: 1, distanceMeters: c.roadDistanceMeters, etaSeconds: c.etaSeconds, score: c.score,
            recommendedPriceCents: req.recommendedPriceCents, expiresAt,
          },
        });
        await tx.providerProfile.update({ where: { id: c.provider.id }, data: { offersReceived: { increment: 1 } } });
        await this.lifecycle.transition(tx, after, req.id, 'OFFERED', { type: 'SYSTEM' }, { type: 'offer.sent', payload: { offerId: offer.id, providerId: c.provider.id, etaSeconds: c.etaSeconds, score: c.score } });
        after(async () => {
          const view = await this.offerView(offer.id);
          this.rt.toProvider(c.provider.id, 'offer:new', view);
          await this.notifications.notify(c.provider.userId, 'MISSION_OFFER', 'Nouvelle mission disponible', `${req.service.name} à ${(c.roadDistanceMeters / 1000).toFixed(1)} km — répondez sous ${timeoutSec} s`, { offerId: offer.id, requestId: req.id });
        });
      });
    } catch (e) {
      // Violation d'unicité (offre concurrente) : un autre dispatch a déjà proposé la demande
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return;
      throw e;
    }
  }

  private async noProvider(req: ServiceRequest, reason: string) {
    await this.lifecycle.inTx(async (tx, after) => {
      await this.lifecycle.transition(tx, after, req.id, 'CANCELLED', { type: 'SYSTEM' }, {
        type: 'search.no_provider', payload: { reason }, data: { cancelledAt: new Date(), cancellationReason: 'NO_PROVIDER_AVAILABLE' },
      });
      after(() => this.notifications.notify(req.customerId, 'NO_PROVIDER', 'Aucun dépanneur disponible', 'Aucun professionnel n’a pu prendre votre demande. Vous n’avez rien à régler. Vous pouvez relancer une demande ou contacter l’assistance.', { requestId: req.id }));
      after(() => this.rt.toAdmins('request:unassigned', { requestId: req.id, reference: req.reference }));
    });
  }

  // ───────────── Réponse du professionnel ─────────────

  /** Données présentées au professionnel (DEP-005). Position approximative avant acceptation (REG-044). */
  async offerView(offerId: string) {
    const o = await this.prisma.missionOffer.findUniqueOrThrow({
      where: { id: offerId },
      include: { request: { include: { service: true, vehicle: true, photos: { select: { id: true } } } } },
    });
    const r = o.request;
    const bounds = await this.priceBounds(r);
    return {
      offerId: o.id, requestId: r.id, reference: r.reference, status: o.status, expiresAt: o.expiresAt,
      service: { code: r.service.code, name: r.service.name }, category: r.category,
      approxLocation: { lat: Math.round(r.lat * 200) / 200, lng: Math.round(r.lng * 200) / 200, city: r.city, postalCode: r.postalCode },
      locationType: r.locationType, vehicleAccessible: r.vehicleAccessible, dangerReported: r.dangerReported,
      distanceMeters: o.distanceMeters, etaSeconds: o.etaSeconds,
      vehicle: { type: r.vehicle.type, brand: r.vehicle.brand, model: r.vehicle.model, motorisation: r.vehicle.motorisation, gearbox: r.vehicle.gearbox },
      description: r.description, diagnosticAnswers: r.diagnosticAnswers, photoIds: r.photos.map((p) => p.id),
      destination: r.destAddress ? { address: r.destAddress, distanceMeters: r.routeDistanceMeters } : null,
      // Prix libre : recommandation issue des règles plateforme, plafond éventuel, règlement en espèces au pro
      recommendedPriceCents: o.recommendedPriceCents,
      estimate: r.estimateMinCents != null ? { minCents: r.estimateMinCents, maxCents: r.estimateMaxCents } : null,
      maxAllowedCents: bounds.maxAllowedCents,
      regulated: bounds.regulated,
      paymentMethod: 'CASH',
    };
  }

  /** Plafond et tarif réglementé applicables (recalculés à partir des règles en vigueur). */
  private async priceBounds(r: ServiceRequest & { service: Service }) {
    const est = await this.pricing.estimate({
      service: r.service, postalCode: r.postalCode, locationType: r.locationType, towDistanceKm: r.routeDistanceMeters ? r.routeDistanceMeters / 1000 : undefined, at: r.createdAt,
    });
    return { maxAllowedCents: est?.maxAllowedCents ?? null, regulated: est?.regulated ?? false };
  }

  /**
   * Acceptation confirmée côté serveur, atomique (REG-006/007, T09). Le professionnel annonce son prix
   * (prix recommandé par défaut), communiqué immédiatement au client. Plafond / tarif réglementé respectés.
   */
  async accept(u: AuthUser, offerId: string, priceCents?: number) {
    if (!u.providerId) throw Errors.forbidden('Profil professionnel requis');
    const offer = await this.prisma.missionOffer.findUnique({ where: { id: offerId }, include: { request: { include: { service: true } } } });
    if (!offer || offer.providerId !== u.providerId) throw Errors.notFound('Proposition');
    if (offer.status !== 'PENDING' || offer.expiresAt <= new Date()) throw new DomainError('OFFER_EXPIRED', 'Cette proposition n’est plus disponible', HttpStatus.GONE);
    const price = priceCents ?? offer.recommendedPriceCents ?? offer.request.recommendedPriceCents;
    if (price == null) throw Errors.invalid('PRICE_REQUIRED', 'Indiquez le prix que vous proposez au client');
    const bounds = await this.priceBounds(offer.request);
    if (bounds.maxAllowedCents != null && price > bounds.maxAllowedCents) {
      throw Errors.invalid('PRICE_ABOVE_MAXIMUM', bounds.regulated ? 'Tarif réglementé : le prix ne peut pas dépasser le montant fixé' : 'Le prix dépasse le plafond fixé pour cette prestation', { maxAllowedCents: bounds.maxAllowedCents });
    }

    return this.lifecycle.inTx(async (tx, after) => {
      const taken = await tx.missionOffer.updateMany({ where: { id: offerId, status: 'PENDING', expiresAt: { gt: new Date() } }, data: { status: 'ACCEPTED', respondedAt: new Date() } });
      if (taken.count !== 1) throw new DomainError('OFFER_EXPIRED', 'Cette proposition n’est plus disponible', HttpStatus.GONE);
      const provider = await tx.providerProfile.findUniqueOrThrow({ where: { id: u.providerId! } });
      // Disponibilité : passage atomique EN_LIGNE → OCCUPE (un pro ne peut pas cumuler deux missions)
      const busy = await tx.providerProfile.updateMany({ where: { id: provider.id, availability: 'EN_LIGNE' }, data: { availability: 'OCCUPE', offersAccepted: { increment: 1 } } });
      if (busy.count !== 1) throw new DomainError('PROVIDER_UNAVAILABLE', 'Vous devez être en ligne et disponible pour accepter', HttpStatus.CONFLICT);
      await this.lifecycle.transition(tx, after, offer.requestId, 'ACCEPTED', { type: 'PROVIDER', userId: u.id }, {
        type: 'offer.accepted', expectFrom: ['OFFERED'], data: { assignedProviderId: provider.id }, payload: { offerId, providerId: provider.id },
      });
      // La contrainte d'unicité sur interventions.requestId garantit une seule attribution définitive
      const intervention = await tx.intervention.create({
        data: { requestId: offer.requestId, providerId: provider.id, companyId: provider.companyId, providerVehicleId: provider.activeVehicleId, etaSeconds: offer.etaSeconds },
      });
      await this.quotes.announce(tx, after, offer.request, price, u.id);
      after(() => this.rt.toProvider(provider.id, 'offer:accepted', { offerId, requestId: offer.requestId }));
      if (provider.companyId) after(() => this.rt.toCompany(provider.companyId!, 'mission:assigned', { requestId: offer.requestId, providerId: provider.id }));
      return { interventionId: intervention.id, requestId: offer.requestId };
    });
  }

  /** Refus → transmission au candidat suivant (REG-015, T10). */
  async reject(u: AuthUser, offerId: string, reason?: string) {
    if (!u.providerId) throw Errors.forbidden('Profil professionnel requis');
    const offer = await this.prisma.missionOffer.findUnique({ where: { id: offerId } });
    if (!offer || offer.providerId !== u.providerId) throw Errors.notFound('Proposition');
    await this.lifecycle.inTx(async (tx, after) => {
      const res = await tx.missionOffer.updateMany({ where: { id: offerId, status: 'PENDING' }, data: { status: 'REJECTED', respondedAt: new Date(), rejectReason: reason } });
      if (res.count !== 1) throw new DomainError('OFFER_EXPIRED', 'Cette proposition n’est plus disponible', HttpStatus.GONE);
      await this.lifecycle.transition(tx, after, offer.requestId, 'SEARCHING', { type: 'PROVIDER', userId: u.id }, { type: 'offer.rejected', expectFrom: ['OFFERED'], payload: { offerId, reason } });
      after(() => this.dispatch(offer.requestId));
    });
    return { ok: true };
  }

  /** Annule la proposition en attente (annulation client). */
  async cancelPendingOffers(tx: Tx, requestId: string) {
    await tx.missionOffer.updateMany({ where: { requestId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  }

  // ───────────── Tâches périodiques ─────────────

  /** Expiration des propositions sans réponse → candidat suivant. */
  @Interval('offers-expiry', 3000)
  async expireOffers() {
    await this.redis.withLock('job:offers-expiry', 10_000, async () => {
      const expired = await this.prisma.missionOffer.findMany({ where: { status: 'PENDING', expiresAt: { lte: new Date() } }, take: 50 });
      for (const o of expired) {
        try {
          await this.lifecycle.inTx(async (tx, after) => {
            const res = await tx.missionOffer.updateMany({ where: { id: o.id, status: 'PENDING', expiresAt: { lte: new Date() } }, data: { status: 'EXPIRED' } });
            if (res.count !== 1) return;
            const r = await tx.serviceRequest.findUnique({ where: { id: o.requestId }, select: { status: true } });
            if (r?.status !== 'OFFERED') return;
            await this.lifecycle.transition(tx, after, o.requestId, 'SEARCHING', { type: 'SYSTEM' }, { type: 'offer.expired', payload: { offerId: o.id, providerId: o.providerId } });
            after(() => this.rt.toProvider(o.providerId, 'offer:expired', { offerId: o.id }));
            after(() => this.dispatch(o.requestId));
          });
        } catch (e) {
          this.logger.warn(`Expiration ${o.id}: ${(e as Error).message}`);
        }
      }
    });
  }

  /** Reprise : demandes en recherche sans proposition active (redémarrage, erreur transitoire). */
  @Interval('search-recovery', 10_000)
  async recoverSearches() {
    await this.redis.withLock('job:search-recovery', 20_000, async () => {
      const stuck = await this.prisma.serviceRequest.findMany({
        where: { status: 'SEARCHING', updatedAt: { lte: new Date(Date.now() - 8000) }, offers: { none: { status: 'PENDING' } } },
        select: { id: true }, take: 50,
      });
      for (const r of stuck) await this.dispatch(r.id).catch((e) => this.logger.warn(`Recovery ${r.id}: ${e.message}`));
    });
  }
}
