import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma, RequestStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { FilesService } from '../../common/files/files.service';
import { DomainError, Errors } from '../../common/http/errors';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { SettingsService } from '../../common/settings/settings.service';
import { haversineMeters } from '../../domain/geo';
import { RoutingService } from '../geo/routing.service';
import { LifecycleService } from '../lifecycle/lifecycle.service';
import { NotificationsService } from '../notifications/notifications.service';
import { QuotesService } from '../quotes/quotes.service';
import { RealtimeService } from '../realtime/realtime.service';
import { CompleteDto, IncidentDto, ProofDto, ProposeQuoteDto } from './interventions.dto';

const TRACKABLE: RequestStatus[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];

@Injectable()
export class InterventionsService {
  private readonly logger = new Logger('Interventions');

  constructor(
    private prisma: PrismaService,
    private lifecycle: LifecycleService,
    private quotes: QuotesService,
    private notifications: NotificationsService,
    private rt: RealtimeService,
    private redis: RedisService,
    private routing: RoutingService,
    private settings: SettingsService,
    private files: FilesService,
  ) {}

  /** Résout par identifiant d'intervention OU de demande, et vérifie que l'appelant est le pro assigné. */
  private async mine(u: AuthUser, id: string) {
    const itv = await this.prisma.intervention.findFirst({ where: { OR: [{ id }, { requestId: id }] }, include: { request: { include: { service: true } } } });
    if (!itv || (!u.providerId || itv.providerId !== u.providerId) && !isStaff(u)) throw Errors.notFound('Mission');
    return itv;
  }

  private actor(u: AuthUser) {
    return { type: isStaff(u) && !u.providerId ? ('ADMIN' as const) : ('PROVIDER' as const), userId: u.id };
  }

  async depart(u: AuthUser, id: string) {
    const itv = await this.mine(u, id);
    return this.lifecycle.inTx(async (tx, after) => {
      await this.lifecycle.transition(tx, after, itv.requestId, 'EN_ROUTE', this.actor(u), { type: 'provider.departed' });
      await tx.intervention.update({ where: { id: itv.id }, data: { departedAt: new Date() } });
      return { status: 'EN_ROUTE' };
    });
  }

  async arrive(u: AuthUser, id: string) {
    const itv = await this.mine(u, id);
    const pos = await this.redis.getJson<{ lat: number; lng: number }>(`track:${itv.requestId}`);
    const distance = pos ? Math.round(haversineMeters(pos, itv.request)) : null;
    return this.lifecycle.inTx(async (tx, after) => {
      await this.lifecycle.transition(tx, after, itv.requestId, 'ARRIVED', this.actor(u), { type: 'provider.arrived', payload: { distanceFromRequestMeters: distance, farFromLocation: distance != null && distance > 500 } });
      await tx.intervention.update({ where: { id: itv.id }, data: { arrivedAt: new Date() } });
      return { status: 'ARRIVED', distanceFromRequestMeters: distance };
    });
  }

  async diagnosis(u: AuthUser, id: string, note?: string) {
    const itv = await this.mine(u, id);
    return this.lifecycle.inTx(async (tx, after) => {
      await this.lifecycle.transition(tx, after, itv.requestId, 'DIAGNOSIS', this.actor(u), { type: 'diagnosis.started', payload: { note } });
      await tx.intervention.update({ where: { id: itv.id }, data: { diagnosisAt: new Date() } });
      return { status: 'DIAGNOSIS' };
    });
  }

  async proposeQuote(u: AuthUser, id: string, dto: ProposeQuoteDto) {
    const itv = await this.mine(u, id);
    return this.quotes.propose(u, itv.requestId, dto);
  }

  /** Un incident « situation dangereuse » non résolu bloque la poursuite (REG-049). */
  private async assertNoSafetyHold(tx: Tx, requestId: string) {
    const hold = await tx.supportTicket.findFirst({ where: { requestId, isIncident: true, reason: 'DANGEROUS_SITUATION', status: { notIn: ['RESOLU', 'CLOS'] } } });
    if (hold) throw new DomainError('SAFETY_HOLD', 'Situation dangereuse signalée : l’intervention ne peut reprendre qu’après levée par le support', HttpStatus.CONFLICT);
  }

  /** Démarrage : depuis DIAGNOSIS (prestation initiale) ou APPROVED (nouveau devis accepté). */
  async start(u: AuthUser, id: string, dto: { note?: string; pickup?: ProofDto }) {
    const itv = await this.mine(u, id);
    return this.lifecycle.inTx(async (tx, after) => {
      await this.assertNoSafetyHold(tx, itv.requestId);
      const quote = await this.quotes.currentAccepted(itv.requestId, tx);
      await this.lifecycle.transition(tx, after, itv.requestId, 'IN_PROGRESS', this.actor(u), {
        type: 'work.started', expectFrom: ['DIAGNOSIS', 'APPROVED'], payload: { note: dto.note, authorizedQuoteVersion: quote?.version, authorizedTotalCents: quote?.totalTtcCents },
      });
      await tx.intervention.update({ where: { id: itv.id }, data: { startedAt: new Date(), ...(dto.pickup ? { pickupProof: { ...dto.pickup, at: new Date().toISOString() } as Prisma.InputJsonValue } : {}) } });
      return { status: 'IN_PROGRESS', authorizedTotalCents: quote?.totalTtcCents };
    });
  }

  /**
   * Clôture (parcours A & B). Le client règle le dépanneur directement, en espèces : le montant déclaré
   * ne peut pas dépasser le dernier prix ACCEPTÉ par le client (REG-024). Aucun frais de plateforme.
   */
  async complete(u: AuthUser, id: string, dto: CompleteDto) {
    const itv = await this.mine(u, id);
    if (itv.request.service.requiresDestination && !dto.delivery) throw Errors.invalid('DELIVERY_PROOF_REQUIRED', 'Preuve de livraison requise pour un remorquage');
    if (dto.delivery?.photoIds?.length) {
      const n = await this.prisma.storedFile.count({ where: { id: { in: dto.delivery.photoIds }, ownerId: u.id, purpose: 'DELIVERY_PROOF' } });
      if (n !== dto.delivery.photoIds.length) throw Errors.invalid('PHOTO_INVALID', 'Photo invalide');
    }
    const agreed = await this.quotes.currentAccepted(itv.requestId);
    if (!agreed) throw Errors.invalid('NO_AGREED_PRICE', 'Aucun prix convenu avec le client');
    const finalPrice = dto.finalPriceCents ?? agreed.totalTtcCents;
    if (finalPrice > agreed.totalTtcCents) {
      throw Errors.invalid('PRICE_ABOVE_AGREED', 'Le montant encaissé ne peut pas dépasser le prix accepté par le client : proposez d’abord un nouveau devis', { agreedPriceCents: agreed.totalTtcCents });
    }
    const result = await this.lifecycle.inTx(async (tx, after) => {
      await this.assertNoSafetyHold(tx, itv.requestId);
      await this.lifecycle.transition(tx, after, itv.requestId, 'COMPLETED', this.actor(u), {
        type: 'work.completed', payload: { note: dto.note, finalPriceCents: finalPrice, agreedPriceCents: agreed.totalTtcCents, paymentMethod: 'CASH' },
      });
      await tx.intervention.update({
        where: { id: itv.id },
        data: { completedAt: new Date(), finalPriceCents: finalPrice, ...(dto.delivery ? { deliveryProof: { ...dto.delivery, at: new Date().toISOString() } as Prisma.InputJsonValue } : {}) },
      });
      await tx.providerProfile.update({ where: { id: itv.providerId }, data: { missionsCompleted: { increment: 1 } } });
      await tx.providerProfile.updateMany({ where: { id: itv.providerId, availability: 'OCCUPE' }, data: { availability: 'EN_LIGNE' } });
      after(() => this.notifications.notify(itv.request.customerId, 'INTERVENTION_COMPLETED', 'Intervention terminée',
        `Montant à régler directement au dépanneur : ${(finalPrice / 100).toFixed(2).replace('.', ',')} € TTC (espèces). Pensez à noter votre dépanneur.`,
        { requestId: itv.requestId, finalPriceCents: String(finalPrice) }));
      return { status: 'COMPLETED', finalPriceCents: finalPrice, paymentMethod: 'CASH' };
    });
    await this.redis.client.del(`track:${itv.requestId}`);
    return result;
  }

  /** Signalements terrain (DEP-006, REG-048/049/050). */
  async incident(u: AuthUser, id: string, dto: IncidentDto) {
    const itv = await this.mine(u, id);
    const r = itv.request;
    return this.lifecycle.inTx(async (tx, after) => {
      await this.lifecycle.event(tx, r.id, `incident.${dto.type.toLowerCase()}`, this.actor(u), { note: dto.note });
      let ticketId: string | undefined;
      if (['DANGEROUS_SITUATION', 'INTERVENTION_IMPOSSIBLE', 'CUSTOMER_ABSENT', 'ACCESS_IMPOSSIBLE', 'VEHICLE_NOT_FOUND'].includes(dto.type)) {
        const t = await tx.supportTicket.create({
          data: {
            reference: `INC-${randomBytes(4).toString('hex').toUpperCase()}`, requestId: r.id, customerId: r.customerId, providerId: itv.providerId, openedById: u.id,
            isIncident: true, reason: dto.type, description: dto.note ?? dto.type, history: { create: { authorId: u.id, body: `Incident signalé par le dépanneur : ${dto.type}${dto.note ? ` — ${dto.note}` : ''}` } },
          },
        });
        ticketId = t.id;
        after(() => this.rt.toAdmins('incident:new', { ticketId: t.id, requestId: r.id, type: dto.type }));
      }
      let status: RequestStatus = r.status;
      const terminal = dto.type === 'INTERVENTION_IMPOSSIBLE' || ((dto.type === 'CUSTOMER_ABSENT' || dto.type === 'VEHICLE_NOT_FOUND' || dto.type === 'ACCESS_IMPOSSIBLE') && ['ARRIVED', 'DIAGNOSIS'].includes(r.status));
      if (terminal) {
        // Les conséquences financières (frais de déplacement) sont arbitrées par le support via le ticket (REG-051)
        await this.lifecycle.transition(tx, after, r.id, 'FAILED', this.actor(u), { type: 'intervention.failed', payload: { reason: dto.type, ticketId }, data: { failureReason: dto.type } });
        const customerFault = dto.type !== 'INTERVENTION_IMPOSSIBLE';
        if (!customerFault) await tx.providerProfile.update({ where: { id: itv.providerId }, data: { missionsFailed: { increment: 1 } } });
        await tx.providerProfile.updateMany({ where: { id: itv.providerId, availability: 'OCCUPE' }, data: { availability: 'EN_LIGNE' } });
        status = 'FAILED';
      }
      const msg: Record<string, string> = {
        DIFFERENT_BREAKDOWN: 'Le dépanneur constate une panne différente : un nouveau devis peut vous être proposé.',
        DANGEROUS_SITUATION: 'Le dépanneur a signalé une situation dangereuse. L’intervention est suspendue et notre support vous contacte.',
        CUSTOMER_ABSENT: 'Le dépanneur ne vous trouve pas sur place. Contactez-le rapidement.',
        VEHICLE_NOT_FOUND: 'Le dépanneur ne trouve pas votre véhicule. Contactez-le rapidement.',
        ACCESS_IMPOSSIBLE: 'Le dépanneur ne peut pas accéder au véhicule.',
        INTERVENTION_IMPOSSIBLE: 'Le dépanneur indique que l’intervention est impossible. Notre support vous contacte.',
      };
      after(() => this.notifications.notify(r.customerId, 'INCIDENT', 'Information sur votre intervention', msg[dto.type], { requestId: r.id }));
      return { status, ticketId };
    });
  }

  /** Suivi GPS (CLI-005, T11) : fréquence limitée, ETA recalculé périodiquement, historique pour rétention définie. */
  async track(u: AuthUser, id: string, dto: { lat: number; lng: number; heading?: number; speed?: number }) {
    const itv = await this.mine(u, id);
    if (!TRACKABLE.includes(itv.request.status)) throw Errors.invalid('TRACKING_CLOSED', 'Suivi non actif pour cette mission');
    const minInterval = await this.settings.get('location.minIntervalSec');
    const throttleKey = `track-throttle:${itv.requestId}`;
    if (!(await this.redis.client.set(throttleKey, '1', 'EX', minInterval, 'NX'))) return { accepted: false };
    const prev = await this.redis.getJson<{ etaSeconds?: number; etaAt?: number }>(`track:${itv.requestId}`);
    let etaSeconds = prev?.etaSeconds;
    let etaAt = prev?.etaAt ?? 0;
    const target = itv.request.status === 'IN_PROGRESS' && itv.request.destLat != null ? { lat: itv.request.destLat, lng: itv.request.destLng! } : { lat: itv.request.lat, lng: itv.request.lng };
    if (Date.now() - etaAt > 30_000) {
      etaSeconds = (await this.routing.estimate({ lat: dto.lat, lng: dto.lng }, target)).durationSeconds;
      etaAt = Date.now();
    }
    const point = { lat: dto.lat, lng: dto.lng, heading: dto.heading, speed: dto.speed, at: new Date().toISOString(), etaSeconds, etaAt };
    await this.redis.setJson(`track:${itv.requestId}`, point, 3600);
    await this.prisma.$transaction([
      this.prisma.locationPing.create({ data: { requestId: itv.requestId, providerId: itv.providerId, lat: dto.lat, lng: dto.lng, heading: dto.heading, speed: dto.speed } }),
      this.prisma.providerProfile.update({ where: { id: itv.providerId }, data: { currentLat: dto.lat, currentLng: dto.lng, lastLocationAt: new Date() } }),
    ]);
    this.rt.toRequest(itv.requestId, 'tracking:update', { requestId: itv.requestId, ...point });
    return { accepted: true, etaSeconds };
  }

  async uploadProofPhoto(u: AuthUser, file: Express.Multer.File | undefined) {
    if (!file) throw Errors.invalid('FILE_REQUIRED', 'Fichier requis');
    const f = await this.files.store(u.id, 'DELIVERY_PROOF', file.buffer);
    return { id: f.id };
  }

  /** Validation de clôture par le client (parcours B étape 18). */
  async customerConfirm(u: AuthUser, requestId: string) {
    const itv = await this.prisma.intervention.findUnique({ where: { requestId }, include: { request: true } });
    if (!itv || itv.request.customerId !== u.id) throw Errors.notFound('Intervention');
    if (itv.request.status !== 'COMPLETED') throw Errors.invalid('NOT_COMPLETED', 'Intervention non terminée');
    await this.prisma.intervention.update({ where: { id: itv.id }, data: { customerConfirmedAt: new Date() } });
    await this.lifecycle.event(null, requestId, 'customer.confirmed_completion', { type: 'CUSTOMER', userId: u.id });
    return { ok: true };
  }
}
