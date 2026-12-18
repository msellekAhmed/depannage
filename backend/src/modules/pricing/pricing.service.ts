import { Injectable } from '@nestjs/common';
import { LocationType, PricingRule, Service } from '@prisma/client';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { SettingsService } from '../../common/settings/settings.service';
import { CountriesService } from '../geo/countries.service';
import { computeQuote, estimateFromReference, PlatformRuleInput, PriceEstimate, TariffInput } from '../../domain/pricing';

export interface PricingRequestContext {
  service: Service;
  postalCode?: string | null;
  /** Pays du lieu de la panne (FR par défaut) : devise, facteur de prix, tarif réglementé */
  countryCode?: string | null;
  locationType: LocationType;
  towDistanceKm?: number;
  at?: Date;
}

/** Règles tarifaires plateforme → estimation client et prix recommandé au professionnel. */
@Injectable()
export class PricingService {
  constructor(private prisma: PrismaService, private settings: SettingsService, private countries: CountriesService) {}

  async platformRule(serviceId: string, postalCode?: string | null, at = new Date(), tx?: Tx): Promise<PricingRule | null> {
    const db = tx ?? this.prisma;
    const dept = postalCode ? postalCode.slice(0, 2) : null;
    const rules = await db.pricingRule.findMany({
      where: { serviceId, active: true, effectiveFrom: { lte: at } },
      include: { zone: true },
      orderBy: { effectiveFrom: 'desc' },
    });
    // Règle de zone prioritaire sur la règle nationale
    return rules.find((r) => r.zone && r.zone.active && dept && r.zone.departments.includes(dept)) ?? rules.find((r) => !r.zoneId) ?? null;
  }

  static toRuleInput(r: PricingRule): PlatformRuleInput {
    return {
      maxTotalCents: r.maxTotalCents, maxNightSurchargeBps: r.maxNightSurchargeBps, maxWeekendSurchargeBps: r.maxWeekendSurchargeBps,
      regulatedPriceCents: r.regulatedPriceCents, regulatedLocationTypes: r.regulatedLocationTypes,
      nightStartHour: r.nightStartHour, nightEndHour: r.nightEndHour,
    };
  }

  static referenceTariff(r: PricingRule, service: Service): TariffInput {
    return {
      basePriceCents: r.refBasePriceCents, travelFeeCents: r.refTravelFeeCents, perKmCents: r.refPerKmCents, includedKm: r.refIncludedKm,
      minimumCents: 0, nightSurchargeBps: r.maxNightSurchargeBps, weekendSurchargeBps: r.maxWeekendSurchargeBps, priceType: service.defaultPriceType,
    };
  }

  /** Estimation (fourchette + prix recommandé). null si aucune règle n'est configurée pour la prestation. */
  async estimate(ctx: PricingRequestContext, tx?: Tx): Promise<(PriceEstimate & { currency: string }) | null> {
    const country = await this.countries.require(ctx.countryCode);
    // Zones tarifaires par département : France uniquement
    const found = await this.platformRule(ctx.service.id, country.code === 'FR' ? ctx.postalCode : null, ctx.at ?? new Date(), tx);
    if (!found) return null;
    const rule = PricingService.localize(found, country);
    const ref = computeQuote(PricingService.referenceTariff(rule, ctx.service), PricingService.toRuleInput(rule), {
      serviceName: ctx.service.name, vatRateBps: ctx.service.vatRateBps, towDistanceKm: ctx.towDistanceKm, locationType: ctx.locationType, at: ctx.at ?? new Date(),
    });
    return { ...estimateFromReference(ref, { spreadBps: await this.settings.get('pricing.estimateSpreadBps'), maxTotalCents: rule.maxTotalCents }), currency: country.currency };
  }

  /**
   * Barème de référence (France, euros) converti pour un pays : montants × facteur (devise locale),
   * tarif réglementé autoroute uniquement là où il existe.
   */
  static localize(r: PricingRule, c: { priceFactor: number; highwayRegulated: boolean }): PricingRule {
    const f = (x: number) => Math.round(x * c.priceFactor);
    return {
      ...r,
      refBasePriceCents: f(r.refBasePriceCents), refTravelFeeCents: f(r.refTravelFeeCents), refPerKmCents: f(r.refPerKmCents),
      maxTotalCents: r.maxTotalCents != null ? f(r.maxTotalCents) : null,
      regulatedPriceCents: c.highwayRegulated ? r.regulatedPriceCents : null,
      regulatedLocationTypes: c.highwayRegulated ? r.regulatedLocationTypes : [],
    };
  }
}
