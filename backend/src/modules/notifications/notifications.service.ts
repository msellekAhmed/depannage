import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../../common/settings/settings.service';
import { RealtimeService } from '../realtime/realtime.service';
import { PushService } from './push.service';

/** Notifications multi-canal : stockage (historique), temps réel, push (REG-010). */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(private prisma: PrismaService, private rt: RealtimeService, private push: PushService, private settings: SettingsService) {}

  async notify(userId: string, type: string, title: string, body: string, data: Record<string, string> = {}) {
    const n = await this.prisma.notification.create({ data: { userId, type, title, body, data: data as Prisma.InputJsonValue } });
    this.rt.toUser(userId, 'notification', n);
    // L'envoi push ne doit jamais bloquer ni faire échouer la transaction métier
    void this.sendPush(n.id, userId, title, body, { ...data, type });
    return n;
  }

  private async sendPush(id: string, userId: string, title: string, body: string, data: Record<string, string>) {
    try {
      if (!(await this.settings.get('notifications.pushEnabled'))) return;
      const tokens = await this.prisma.pushToken.findMany({ where: { userId }, select: { token: true } });
      if (!tokens.length) return;
      const invalid = await this.push.send(tokens.map((t) => t.token), title, body, data);
      if (invalid.length) await this.prisma.pushToken.deleteMany({ where: { token: { in: invalid } } });
      await this.prisma.notification.update({ where: { id }, data: { pushedAt: new Date() } });
    } catch (e) {
      this.logger.warn(`Push échoué: ${(e as Error).message}`);
    }
  }

  list(userId: string) {
    return this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  async markRead(userId: string, ids?: string[]) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
    return { ok: true };
  }
}
