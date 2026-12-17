import { Injectable } from '@nestjs/common';
import { Prisma, TicketStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';

@Injectable()
export class SupportService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notifications: NotificationsService, private rt: RealtimeService) {}

  async open(u: AuthUser, dto: { requestId?: string; reason: string; description: string; attachments?: string[] }) {
    let customerId: string | null = null, providerId: string | null = null;
    if (dto.requestId) {
      const r = await this.prisma.serviceRequest.findUnique({ where: { id: dto.requestId } });
      if (!r || (r.customerId !== u.id && r.assignedProviderId !== u.providerId && !isStaff(u))) throw Errors.notFound('Demande');
      customerId = r.customerId;
      providerId = r.assignedProviderId;
    } else if (u.providerId) providerId = u.providerId;
    else customerId = u.id;
    const t = await this.prisma.supportTicket.create({
      data: {
        reference: `REC-${randomBytes(4).toString('hex').toUpperCase()}`, requestId: dto.requestId, customerId, providerId, openedById: u.id,
        isIncident: isStaff(u), reason: dto.reason, description: dto.description, attachments: dto.attachments ?? [],
        history: { create: { authorId: u.id, body: dto.description } },
      },
    });
    this.rt.toAdmins('ticket:new', { id: t.id, reference: t.reference });
    return t;
  }

  async mine(u: AuthUser) {
    return this.prisma.supportTicket.findMany({ where: { openedById: u.id }, orderBy: { createdAt: 'desc' } });
  }

  async get(u: AuthUser, id: string) {
    const t = await this.prisma.supportTicket.findUnique({ where: { id }, include: { history: { orderBy: { createdAt: 'asc' } } } });
    if (!t || (t.openedById !== u.id && !isStaff(u))) throw Errors.notFound('Réclamation');
    return isStaff(u) ? t : { ...t, history: t.history.filter((h) => !h.internal) };
  }

  async reply(u: AuthUser, id: string, dto: { body: string; internal?: boolean }) {
    const t = await this.get(u, id);
    const staff = isStaff(u);
    const entry = await this.prisma.ticketEntry.create({ data: { ticketId: t.id, authorId: u.id, body: dto.body, internal: staff && !!dto.internal } });
    if (staff && !dto.internal && t.openedById !== u.id) {
      await this.notifications.notify(t.openedById, 'TICKET_REPLY', `Réponse à votre réclamation ${t.reference}`, dto.body.slice(0, 140), { ticketId: t.id });
    }
    if (!staff && t.status === 'EN_ATTENTE') await this.prisma.supportTicket.update({ where: { id }, data: { status: 'EN_COURS' } });
    return entry;
  }

  // ───── Back-office ─────
  list(q: { status?: TicketStatus; incident?: boolean; skip: number; take: number }) {
    const where: Prisma.SupportTicketWhereInput = { ...(q.status ? { status: q.status } : {}), ...(q.incident != null ? { isIncident: q.incident } : {}) };
    return Promise.all([this.prisma.supportTicket.findMany({ where, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.take }), this.prisma.supportTicket.count({ where })]);
  }

  async update(u: AuthUser, id: string, dto: { status?: TicketStatus; assigneeId?: string; decision?: string }) {
    const before = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!before) throw Errors.notFound('Réclamation');
    if (dto.status === 'CLOS' && !dto.decision && !before.decision) throw Errors.invalid('DECISION_REQUIRED', 'Une décision est requise pour clore');
    const t = await this.prisma.supportTicket.update({ where: { id }, data: dto });
    if (dto.status && dto.status !== before.status) {
      await this.prisma.ticketEntry.create({ data: { ticketId: id, authorId: u.id, body: `Statut : ${before.status} → ${dto.status}${dto.decision ? ` — décision : ${dto.decision}` : ''}`, internal: false, statusChange: dto.status } });
      await this.notifications.notify(t.openedById, 'TICKET_STATUS', `Réclamation ${t.reference}`, `Statut mis à jour : ${dto.status}`, { ticketId: t.id });
    }
    await this.audit.log(u, 'ticket.update', 'support_ticket', id, { before, after: dto });
    return t;
  }
}
