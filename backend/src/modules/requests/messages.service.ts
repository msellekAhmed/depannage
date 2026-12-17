import { Injectable } from '@nestjs/common';
import { AuthUser } from '../../common/auth/auth-user';
import { Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PRESET_MESSAGES } from '../catalog/labels';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RequestsService } from './requests.service';

const CHAT_STATUSES = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'PAYMENT_PENDING'];

/** Communication client ↔ dépanneur associée à la demande (CLI-006). */
@Injectable()
export class MessagesService {
  constructor(private prisma: PrismaService, private requests: RequestsService, private rt: RealtimeService, private notifications: NotificationsService) {}

  async list(u: AuthUser, requestId: string) {
    await this.requests.assertAccess(u, requestId);
    return this.prisma.message.findMany({ where: { requestId }, orderBy: { createdAt: 'asc' }, include: { sender: { select: { id: true, firstName: true } } } });
  }

  async send(u: AuthUser, requestId: string, dto: { presetCode?: string; body?: string }) {
    const r = await this.requests.assertAccess(u, requestId);
    const isCustomer = r.customerId === u.id;
    const isProvider = !!u.providerId && r.assignedProviderId === u.providerId;
    if (!isCustomer && !isProvider) throw Errors.forbidden('Seuls le client et le dépanneur assigné peuvent échanger');
    if (!CHAT_STATUSES.includes(r.status)) throw Errors.invalid('CHAT_CLOSED', 'La messagerie n’est pas disponible à ce stade');
    let body = dto.body?.trim();
    if (dto.presetCode) {
      body = PRESET_MESSAGES[dto.presetCode];
      if (!body) throw Errors.invalid('PRESET_UNKNOWN', 'Message prédéfini inconnu');
    }
    if (!body) throw Errors.invalid('MESSAGE_EMPTY', 'Message vide');
    const msg = await this.prisma.message.create({
      data: { requestId, senderId: u.id, kind: dto.presetCode ? 'PRESET' : 'TEXT', presetCode: dto.presetCode, body: body.slice(0, 1000) },
      include: { sender: { select: { id: true, firstName: true } } },
    });
    this.rt.toRequest(requestId, 'message:new', msg);
    const recipient = isCustomer ? (await this.prisma.providerProfile.findUnique({ where: { id: r.assignedProviderId! }, select: { userId: true } }))?.userId : r.customerId;
    if (recipient) await this.notifications.notify(recipient, 'MESSAGE', `Message de ${msg.sender?.firstName ?? ''}`.trim(), body.slice(0, 140), { requestId });
    return msg;
  }

  /**
   * Coordonnées d'appel (CLI-006) : uniquement pendant la mission. Un numéro masqué (Twilio Proxy, etc.)
   * peut être substitué ici sans changement côté applications.
   */
  async contact(u: AuthUser, requestId: string) {
    const r = await this.requests.assertAccess(u, requestId);
    if (!CHAT_STATUSES.slice(0, 7).includes(r.status)) throw Errors.invalid('CONTACT_UNAVAILABLE', 'Contact disponible uniquement pendant l’intervention');
    if (r.customerId === u.id) {
      const p = await this.prisma.providerProfile.findUniqueOrThrow({ where: { id: r.assignedProviderId! }, include: { user: { select: { phone: true, firstName: true } } } });
      return { name: p.user.firstName, phone: p.user.phone, masked: false };
    }
    const c = await this.prisma.user.findUniqueOrThrow({ where: { id: r.customerId }, select: { phone: true, firstName: true } });
    return { name: c.firstName, phone: c.phone, masked: false };
  }
}
