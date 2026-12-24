import { Injectable } from '@nestjs/common';
import { RequestStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { SettingsService } from '../../common/settings/settings.service';
import { RoutingService } from '../geo/routing.service';
import { RealtimeService } from '../realtime/realtime.service';

/** Statuts pendant lesquels le client suit le déplacement de son dépanneur (après acceptation, jusqu'à la fin). */
export const TRACKABLE: RequestStatus[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];

export interface TrackPoint {
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  at: string;
  etaSeconds?: number;
  etaAt?: number;
}

interface TrackedRequest {
  id: string;
  status: RequestStatus;
  lat: number;
  lng: number;
  destLat: number | null;
  destLng: number | null;
}

/** Nombre maximal de points renvoyés pour tracer le trajet du dépanneur. */
const TRAIL_POINTS = 300;

/**
 * Suivi en direct du dépanneur par le client (CLI-005) : la position exacte n'est partagée qu'une fois
 * la mission acceptée. Chaque point reçu (écran de mission OU tableau de bord du pro) est diffusé au client,
 * historisé (durée de conservation limitée) et sert à recalculer l'heure d'arrivée.
 */
@Injectable()
export class TrackingService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private settings: SettingsService,
    private routing: RoutingService,
    private rt: RealtimeService,
  ) {}

  static key(requestId: string) {
    return `track:${requestId}`;
  }

  /** Mission en cours du professionnel (la plus récente), si elle est suivie. */
  async activeRequestOf(providerId: string): Promise<TrackedRequest | null> {
    return this.prisma.serviceRequest.findFirst({
      where: { assignedProviderId: providerId, status: { in: TRACKABLE } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, lat: true, lng: true, destLat: true, destLng: true },
    });
  }

  /**
   * Enregistre et diffuse une position pour une mission. Fréquence limitée (location.minIntervalSec) :
   * renvoie accepted=false si le point est trop rapproché du précédent.
   */
  async record(req: TrackedRequest, providerId: string, dto: { lat: number; lng: number; heading?: number; speed?: number }) {
    if (!TRACKABLE.includes(req.status)) return { accepted: false as const };
    const minInterval = await this.settings.get('location.minIntervalSec');
    if (!(await this.redis.client.set(`track-throttle:${req.id}`, '1', 'EX', minInterval, 'NX'))) return { accepted: false as const };
    const prev = await this.redis.getJson<TrackPoint>(TrackingService.key(req.id));
    let etaSeconds = prev?.etaSeconds;
    let etaAt = prev?.etaAt ?? 0;
    // Pendant un remorquage : arrivée à destination ; sinon arrivée sur le lieu de la panne
    const target = req.status === 'IN_PROGRESS' && req.destLat != null && req.destLng != null ? { lat: req.destLat, lng: req.destLng } : { lat: req.lat, lng: req.lng };
    if (Date.now() - etaAt > 30_000) {
      etaSeconds = (await this.routing.estimate({ lat: dto.lat, lng: dto.lng }, target)).durationSeconds;
      etaAt = Date.now();
    }
    const point: TrackPoint = { lat: dto.lat, lng: dto.lng, heading: dto.heading ?? undefined, speed: dto.speed ?? undefined, at: new Date().toISOString(), etaSeconds, etaAt };
    await this.redis.setJson(TrackingService.key(req.id), point, 3600);
    await this.prisma.$transaction([
      this.prisma.locationPing.create({ data: { requestId: req.id, providerId, lat: dto.lat, lng: dto.lng, heading: dto.heading, speed: dto.speed } }),
      this.prisma.providerProfile.update({ where: { id: providerId }, data: { currentLat: dto.lat, currentLng: dto.lng, lastLocationAt: new Date(), locationSource: 'GPS' } }),
    ]);
    this.rt.toRequest(req.id, 'tracking:update', { requestId: req.id, ...point });
    return { accepted: true as const, etaSeconds };
  }

  /**
   * Dernière position connue pour une mission suivie. Juste après l'acceptation (aucun point encore reçu
   * pour la mission), position GPS récente du dépanneur, pour que le client le voie tout de suite.
   */
  async current(req: { id: string; status: RequestStatus; assignedProviderId: string | null }): Promise<TrackPoint | null> {
    if (!TRACKABLE.includes(req.status)) return null;
    const point = await this.redis.getJson<TrackPoint>(TrackingService.key(req.id));
    if (point) return point;
    if (!req.assignedProviderId) return null;
    const p = await this.prisma.providerProfile.findUnique({ where: { id: req.assignedProviderId }, select: { currentLat: true, currentLng: true, lastLocationAt: true, locationSource: true } });
    const maxAge = (await this.settings.get('location.liveMaxAgeSec')) * 3;
    if (!p || p.locationSource !== 'GPS' || p.currentLat == null || p.currentLng == null || !p.lastLocationAt || Date.now() - p.lastLocationAt.getTime() > maxAge * 1000) return null;
    return { lat: p.currentLat, lng: p.currentLng, at: p.lastLocationAt.toISOString() };
  }

  /** Trajet parcouru depuis l'acceptation (points les plus récents), pour l'afficher au client. */
  async trail(req: { id: string; status: RequestStatus }): Promise<Array<[number, number]>> {
    if (!TRACKABLE.includes(req.status)) return [];
    const pings = await this.prisma.locationPing.findMany({ where: { requestId: req.id }, orderBy: { recordedAt: 'desc' }, take: TRAIL_POINTS, select: { lat: true, lng: true } });
    return pings.reverse().map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5]);
  }

  async clear(requestId: string) {
    await this.redis.client.del(TrackingService.key(requestId));
  }
}
