import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma, RequestStatus } from '@prisma/client';
import { DomainError } from '../../common/http/errors';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { Actor, canTransition } from '../../domain/request-state-machine';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { CUSTOMER_SILENT, STATUS_LABELS } from './status-labels';

export interface ActorRef {
  type: Actor;
  userId?: string;
}

type After = (fn: () => unknown) => void;

/**
 * Point unique de changement de statut d'une demande :
 *  - contrôle de la transition (machine à états),
 *  - mise à jour conditionnelle (statut attendu + version) → pas de transition concurrente,
 *  - événement d'historique (REG-008),
 *  - notifications et diffusion temps réel APRÈS commit.
 */
@Injectable()
export class LifecycleService {
  private readonly logger = new Logger('Lifecycle');
  constructor(private prisma: PrismaService, private notifications: NotificationsService, private rt: RealtimeService) {}

  /** Exécute fn dans une transaction ; les callbacks `after` ne s'exécutent qu'après commit. */
  async inTx<T>(fn: (tx: Tx, after: After) => Promise<T>): Promise<T> {
    const callbacks: Array<() => unknown> = [];
    const result = await this.prisma.$transaction((tx) => fn(tx, (cb) => callbacks.push(cb)), { isolationLevel: 'ReadCommitted', timeout: 15_000 });
    for (const cb of callbacks) {
      try {
        await cb();
      } catch (e) {
        this.logger.error(`Post-commit: ${(e as Error).message}`);
      }
    }
    return result;
  }

  async transition(
    tx: Tx,
    after: After,
    requestId: string,
    to: RequestStatus,
    actor: ActorRef,
    opts: { type?: string; payload?: Record<string, unknown>; data?: Prisma.ServiceRequestUpdateManyMutationInput; expectFrom?: RequestStatus[] } = {},
  ) {
    const req = await tx.serviceRequest.findUnique({ where: { id: requestId }, select: { id: true, status: true, version: true, customerId: true, reference: true, assignedProviderId: true } });
    if (!req) throw new DomainError('NOT_FOUND', 'Demande introuvable', HttpStatus.NOT_FOUND);
    if (opts.expectFrom && !opts.expectFrom.includes(req.status)) {
      throw new DomainError('INVALID_STATE', `Action impossible au statut ${req.status}`, HttpStatus.CONFLICT);
    }
    if (!canTransition(req.status, to, actor.type)) {
      throw new DomainError('INVALID_TRANSITION', `Transition interdite : ${req.status} → ${to}`, HttpStatus.CONFLICT);
    }
    const res = await tx.serviceRequest.updateMany({
      where: { id: requestId, status: req.status, version: req.version },
      data: { ...opts.data, status: to, version: { increment: 1 } },
    });
    if (res.count !== 1) throw new DomainError('CONCURRENT_UPDATE', 'La demande a été modifiée entre-temps, réessayez', HttpStatus.CONFLICT);
    await tx.interventionEvent.create({
      data: {
        requestId, type: opts.type ?? `status.${to.toLowerCase()}`, fromStatus: req.status, toStatus: to,
        actorId: actor.userId, actorRole: actor.type, payload: (opts.payload ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
    after(async () => {
      const payload = { requestId, reference: req.reference, from: req.status, status: to, at: new Date().toISOString(), ...opts.payload };
      this.rt.toRequest(requestId, 'request:status', payload);
      this.rt.toAdmins('request:status', payload);
      if (req.assignedProviderId) this.rt.toProvider(req.assignedProviderId, 'request:status', payload);
      if (!CUSTOMER_SILENT.includes(to)) {
        await this.notifications.notify(req.customerId, 'REQUEST_STATUS', STATUS_LABELS[to], `Demande ${req.reference} : ${STATUS_LABELS[to].toLowerCase()}.`, { requestId, status: to });
      }
    });
    return { from: req.status, to };
  }

  /** Événement sans changement de statut (ex. nouveau devis, incident, position, message). */
  async event(tx: Tx | null, requestId: string, type: string, actor: ActorRef, payload?: Record<string, unknown>) {
    const db = tx ?? this.prisma;
    return db.interventionEvent.create({
      data: { requestId, type, actorId: actor.userId, actorRole: actor.type, payload: (payload ?? undefined) as Prisma.InputJsonValue | undefined },
    });
  }
}
