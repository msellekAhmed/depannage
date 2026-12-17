import { Injectable } from '@nestjs/common';
import { LocationType, PricingRule, ProviderTariff, Service } from '@prisma/client';
import { PrismaService, Tx } from '../../common/prisma/prisma.service';
import { computeQuote, PlatformRuleInput, QuoteComputation, TariffInput } from '../../domain/pricing';

export interface PricingRequestContext {
  service: Service;
  postalCode?: string | null;
  locationType: LocationType;
  towDistanceKm?: number;
  at?: Date;
}

/** Accès aux grilles (professionnel > entreprise > référence plateforme) et aux règles plateforme. */
@Injectable()
export class PricingService {
  constructor(private prisma: PrismaService) {}

  async platformRule(serviceId: string, postalCode?: string | null, at = new Date(), tx?: Tx): Promise<PricingRule | null> {
    const db = tx ?? this.prisma;
    const dept = postalCode ? (postalCode.startsWith('20') ? postalCode.slice(0, 2) : postalCode.slice(0, 2)) : null;
    const rules = await db.pricingRule.findMany({
      where: { serviceId, active: true, effectiveFrom: { lte: at } },
      include: { zone: true },
      orderBy: { effectiveFrom: 'desc' },
    });
    // Règle de zone prioritaire sur la règle nationale
    return rules.find((r) => r.zone && r.zone.active && dept && r.zone.departments.includes(dept)) ?? rules.find((r) => !r.zoneId) ?? null;
  }

  static toRuleInput(r: PricingRule | null): PlatformRuleInput | null {
    if (!r) return null;
    return {
      maxTotalCents: r.maxTotalCents, maxNightSurchargeBps: r.maxNightSurchargeBps, maxWeekendSurchargeBps: r.maxWeekendSurchargeBps,
      regulatedPriceCents: r.regulatedPriceCents, regulatedLocationTypes: r.regulatedLocationTypes, serviceFeeCents: r.serviceFeeCents,
      nightStartHour: r.nightStartHour, nightEndHour: r.nightEndHour,
    };
  }

  static referenceTariff(r: PricingRule, service: Service): TariffInput {
    return {
      basePriceCents: r.refBasePriceCents, travelFeeCents: r.refTravelFeeCents, perKmCents: r.refPerKmCents, includedKm: r.refIncludedKm,
      minimumCents: 0, nightSurchargeBps: r.maxNightSurchargeBps, weekendSurchargeBps: r.maxWeekendSurchargeBps, priceType: service.defaultPriceType,
    };
  }

  static tariffInput(t: ProviderTariff): TariffInput {
    return {
      basePriceCents: t.basePriceCents, travelFeeCents: t.travelFeeCents, perKmCents: t.perKmCents, includedKm: t.includedKm,
      minimumCents: t.minimumCents, nightSurchargeBps: t.nightSurchargeBps, weekendSurchargeBps: t.weekendSurchargeBps, priceType: t.priceType,
      extraFees: (t.extraFees as TariffInput['extraFees']) ?? null,
    };
  }

  /** Grille applicable à un professionnel pour une prestation : la sienne, sinon celle de son entreprise. */
  async tariffFor(providerId: string, companyId: string | null, serviceId: string, tx?: Tx): Promise<ProviderTariff | null> {
    const db = tx ?? this.prisma;
    const own = await db.providerTariff.findUnique({ where: { providerId_serviceId: { providerId, serviceId } } });
    if (own) return own;
    return companyId ? db.providerTariff.findUnique({ where: { companyId_serviceId: { companyId, serviceId } } }) : null;
  }

  /** Prix calculé avec une grille donnée (ou la référence plateforme si absente). */
  quote(ctx: PricingRequestContext, rule: PricingRule | null, tariff: ProviderTariff | null): QuoteComputation | null {
    const tariffIn = tariff ? PricingService.tariffInput(tariff) : rule ? PricingService.referenceTariff(rule, ctx.service) : null;
    if (!tariffIn) return null;
    return computeQuote(tariffIn, PricingService.toRuleInput(rule), {
      serviceName: ctx.service.name, vatRateBps: ctx.service.vatRateBps, towDistanceKm: ctx.towDistanceKm, locationType: ctx.locationType, at: ctx.at ?? new Date(),
    });
  }
}
