import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { SettingsService } from '../../common/settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EligibilityService, missingDocuments } from '../providers/eligibility.service';

/** Tâches planifiées, protégées par verrou distribué (une seule instance les exécute). */
@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');
  constructor(private prisma: PrismaService, private redis: RedisService, private settings: SettingsService, private notifications: NotificationsService, private eligibility: EligibilityService) {}

  /** DEP-002 / T05 : documents expirés → statut EXPIRED ; profils sans documents de base → EXPIRE + hors ligne. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async expireDocuments() {
    await this.redis.withLock('job:doc-expiry', 120_000, async () => {
      const now = new Date();
      const expired = await this.prisma.providerDocument.findMany({ where: { status: 'VALID', expiresAt: { lte: now } } });
      if (!expired.length) return;
      await this.prisma.providerDocument.updateMany({ where: { id: { in: expired.map((d) => d.id) } }, data: { status: 'EXPIRED' } });
      const providerIds = new Set<string>();
      for (const d of expired) {
        if (d.providerId) providerIds.add(d.providerId);
        if (d.companyId) (await this.prisma.providerProfile.findMany({ where: { companyId: d.companyId }, select: { id: true } })).forEach((p) => providerIds.add(p.id));
        if (d.providerVehicleId) (await this.prisma.providerProfile.findMany({ where: { activeVehicleId: d.providerVehicleId }, select: { id: true } })).forEach((p) => providerIds.add(p.id));
      }
      for (const id of providerIds) {
        const p = await this.prisma.providerProfile.findUniqueOrThrow({ where: { id } });
        const missing = missingDocuments(p, await this.eligibility.docsFor([p]));
        if (missing.length && p.verificationStatus === 'APPROUVE' && (await this.eligibility.documentsRequired())) {
          await this.prisma.providerProfile.update({ where: { id }, data: { verificationStatus: 'EXPIRE', availability: p.availability === 'OCCUPE' ? 'OCCUPE' : 'HORS_LIGNE' } });
        }
        await this.notifications.notify(p.userId, 'DOCUMENT_EXPIRED', 'Document expiré', `Un justificatif a expiré (${missing.join(', ') || 'document lié à une prestation'}). Merci de le mettre à jour depuis votre dossier.`, {});
      }
      this.logger.log(`${expired.length} document(s) expiré(s), ${providerIds.size} profil(s) réévalué(s)`);
    });
  }

  /** Rappel 30 jours avant expiration. */
  @Cron(CronExpression.EVERY_DAY_AT_9AM, { timeZone: 'Europe/Paris' })
  async remindExpiring() {
    await this.redis.withLock('job:doc-reminder', 300_000, async () => {
      const in30 = new Date(Date.now() + 30 * 86_400_000);
      const in29 = new Date(Date.now() + 29 * 86_400_000);
      const docs = await this.prisma.providerDocument.findMany({ where: { status: 'VALID', expiresAt: { gt: in29, lte: in30 } }, include: { provider: true } });
      for (const d of docs) if (d.provider) await this.notifications.notify(d.provider.userId, 'DOCUMENT_EXPIRING', 'Document bientôt expiré', `Votre document ${d.type} expire le ${d.expiresAt!.toLocaleDateString('fr-FR')}.`, {});
    });
  }

  /** REG-045 / RGPD : purge de l'historique de géolocalisation au-delà de la durée de conservation. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM, { timeZone: 'Europe/Paris' })
  async purgeLocations() {
    await this.redis.withLock('job:loc-purge', 600_000, async () => {
      const days = await this.settings.get('location.retentionDays');
      const res = await this.prisma.locationPing.deleteMany({ where: { recordedAt: { lt: new Date(Date.now() - days * 86_400_000) } } });
      // Positions courantes des pros hors ligne : non conservées
      await this.prisma.providerProfile.updateMany({ where: { availability: 'HORS_LIGNE', lastLocationAt: { lt: new Date(Date.now() - 86_400_000) } }, data: { currentLat: null, currentLng: null } });
      this.logger.log(`Purge géolocalisation : ${res.count} point(s)`);
    });
  }

  /** Professionnels « en ligne » sans position depuis 15 min → hors ligne (évite des propositions vaines). */
  @Interval('stale-providers', 60_000)
  async offlineStaleProviders() {
    await this.redis.withLock('job:stale', 50_000, async () => {
      const stale = await this.prisma.providerProfile.findMany({ where: { availability: 'EN_LIGNE', OR: [{ lastLocationAt: null }, { lastLocationAt: { lt: new Date(Date.now() - 15 * 60_000) } }] }, select: { id: true, userId: true } });
      if (!stale.length) return;
      await this.prisma.providerProfile.updateMany({ where: { id: { in: stale.map((s) => s.id) }, availability: 'EN_LIGNE' }, data: { availability: 'HORS_LIGNE' } });
      for (const s of stale) await this.notifications.notify(s.userId, 'AUTO_OFFLINE', 'Vous êtes passé hors ligne', 'Aucune position reçue depuis 15 minutes.', {});
    });
  }
}
