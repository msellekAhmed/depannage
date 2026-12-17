import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConnectedSocket, MessageBody, OnGatewayConnection, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AppConfig } from '../../config/app-config';
import { AuthUser, isStaff } from '../../common/auth/auth-user';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Canal temps réel (§21.5) : statuts, positions, messages, propositions de mission.
 * Les clients doivent aussi pouvoir resynchroniser l'état via l'API REST après coupure réseau.
 * Rooms : user:{id}, provider:{id}, request:{id}, admin.
 */
@WebSocketGateway({ namespace: '/rt', cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger('Realtime');
  @WebSocketServer() server: Server;

  constructor(private jwt: JwtService, private cfg: AppConfig, private prisma: PrismaService) {}

  async handleConnection(socket: Socket) {
    try {
      const token = (socket.handshake.auth?.token as string) ?? (socket.handshake.headers.authorization ?? '').replace('Bearer ', '');
      const p = this.jwt.verify(token, { secret: this.cfg.jwtAccessSecret });
      const user: AuthUser = { id: p.sub, roles: p.roles, providerId: p.pid, companyId: p.cid, companyRole: p.crole };
      socket.data.user = user;
      await socket.join(`user:${user.id}`);
      if (user.providerId) await socket.join(`provider:${user.providerId}`);
      if (user.companyId && (user.companyRole === 'OWNER' || user.companyRole === 'MANAGER')) await socket.join(`company:${user.companyId}`);
      if (isStaff(user)) await socket.join('admin');
    } catch {
      socket.emit('error', { code: 'UNAUTHENTICATED' });
      socket.disconnect(true);
    }
  }

  @SubscribeMessage('request:subscribe')
  async subscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: { requestId: string }) {
    const user: AuthUser | undefined = socket.data.user;
    if (!user || typeof body?.requestId !== 'string') return { ok: false };
    const r = await this.prisma.serviceRequest.findUnique({ where: { id: body.requestId }, select: { customerId: true, assignedProviderId: true, intervention: { select: { companyId: true } } } }).catch(() => null);
    if (!r) return { ok: false };
    const allowed =
      r.customerId === user.id ||
      (!!user.providerId && r.assignedProviderId === user.providerId) ||
      (!!user.companyId && r.intervention?.companyId === user.companyId && user.companyRole !== 'TECHNICIAN') ||
      isStaff(user);
    if (!allowed) return { ok: false };
    await socket.join(`request:${body.requestId}`);
    return { ok: true };
  }

  @SubscribeMessage('request:unsubscribe')
  async unsubscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: { requestId: string }) {
    await socket.leave(`request:${body?.requestId}`);
    return { ok: true };
  }

  emit(room: string, event: string, payload: unknown) {
    this.server?.to(room).emit(event, payload);
  }
}
