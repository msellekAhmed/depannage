import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

/** Paramètres administrables par défaut (ADM-008). Toute valeur peut être surchargée en base. */
export const DEFAULT_SETTINGS = {
  'matching.initialRadiusKm': 15,
  'matching.radiusStepsKm': [30, 60],
  'matching.offerTimeoutSec': 45,
  /** Délai de réponse d'un dépanneur choisi par le client sur la carte */
  'matching.selectedOfferTimeoutSec': 120,
  'matching.maxOffersPerRound': 8,
  'matching.maxSearchDurationSec': 900,
  'matching.weights': { eta: 0.55, rating: 0.2, reliability: 0.15, technical: 0.1 },
  'geo.averageSpeedKmh': 38,
  'geo.roadFactor': 1.35,
  'location.retentionDays': 30,
  'location.minIntervalSec': 4,
  /** Âge maximal d'une position GPS pour recevoir des demandes autour de soi (hors zones d'intervention) */
  'location.liveMaxAgeSec': 300,
  /**
   * Justificatifs de base (identité, permis, Kbis, assurances, carte grise) obligatoires pour soumettre le dossier,
   * être validé et recevoir des missions. false (lancement) : facultatifs, un rappel est affiché tant qu'ils manquent.
   * L'agrément autoroute et les documents exigés par une prestation restent toujours obligatoires.
   */
  'providers.documentsRequired': false,
  /** Écart de la fourchette d'estimation autour du prix recommandé (1500 = ±15 %) */
  'pricing.estimateSpreadBps': 1500,
  'notifications.pushEnabled': true,
  'legal.cguVersion': '2026-01',
  'legal.privacyVersion': '2026-01',
  'reviews.windowDays': 30,
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;
type SettingValue<K extends SettingKey> = (typeof DEFAULT_SETTINGS)[K] extends readonly unknown[]
  ? (typeof DEFAULT_SETTINGS)[K]
  : (typeof DEFAULT_SETTINGS)[K] extends number
    ? number
    : (typeof DEFAULT_SETTINGS)[K] extends string
      ? string
      : (typeof DEFAULT_SETTINGS)[K];

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService, private redis: RedisService) {}

  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const cached = await this.redis.getJson<{ v: SettingValue<K> }>(`setting:${key}`);
    if (cached) return cached.v;
    const row = await this.prisma.setting.findUnique({ where: { key } });
    const v = (row ? row.value : DEFAULT_SETTINGS[key]) as SettingValue<K>;
    await this.redis.setJson(`setting:${key}`, { v }, 60);
    return v;
  }

  async all() {
    const rows = await this.prisma.setting.findMany();
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  async set(key: SettingKey, value: unknown, actorId: string) {
    await this.prisma.setting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue, updatedById: actorId },
      update: { value: value as Prisma.InputJsonValue, updatedById: actorId },
    });
    await this.redis.client.del(`setting:${key}`);
  }
}
