import { LocationType, PriceType, QuoteItemKind } from '@prisma/client';
import { bps, vatOf } from '../common/money';

/** Grille du professionnel (ou référence plateforme si le pro n'a pas de grille). */
export interface TariffInput {
  basePriceCents: number;
  travelFeeCents: number;
  perKmCents: number;
  includedKm: number;
  minimumCents: number;
  nightSurchargeBps: number;
  weekendSurchargeBps: number;
  priceType: PriceType;
  extraFees?: Array<{ code: string; label: string; amountCents: number; always?: boolean }> | null;
}

/** Règle plateforme (plafonds, tarifs réglementés, frais de service). */
export interface PlatformRuleInput {
  maxTotalCents?: number | null;
  maxNightSurchargeBps: number;
  maxWeekendSurchargeBps: number;
  /** Prix TTC réglementé (REG-025) */
  regulatedPriceCents?: number | null;
  regulatedLocationTypes: LocationType[];
  serviceFeeCents: number;
  nightStartHour: number;
  nightEndHour: number;
}

export interface PricingContext {
  serviceName: string;
  vatRateBps: number;
  /** Distance de remorquage (km), si destination */
  towDistanceKm?: number;
  locationType: LocationType;
  at: Date;
  timeZone?: string;
}

export interface QuoteLine {
  kind: QuoteItemKind;
  label: string;
  quantity: number;
  unitPriceCents: number;
  totalHtCents: number;
  vatRateBps: number;
  platformFee: boolean;
  isAdditional: boolean;
}

export interface QuoteComputation {
  priceType: PriceType;
  items: QuoteLine[];
  subtotalHtCents: number;
  vatCents: number;
  totalTtcCents: number;
  /** HT de la part professionnelle (assiette de commission, REG-029) */
  providerHtCents: number;
  providerVatCents: number;
  platformFeeHtCents: number;
  platformFeeVatCents: number;
  flags: { regulated: boolean; capped: boolean; night: boolean; weekend: boolean; minimumApplied: boolean };
}

export function localTimeParts(at: Date, timeZone = 'Europe/Paris') {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(at);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  return { hour, isWeekend: wd === 'Sat' || wd === 'Sun' };
}

export function isNight(hour: number, start: number, end: number): boolean {
  return start > end ? hour >= start || hour < end : hour >= start && hour < end;
}

const line = (kind: QuoteItemKind, label: string, qty: number, unit: number, vat: number, platformFee = false): QuoteLine => ({
  kind,
  label,
  quantity: qty,
  unitPriceCents: unit,
  totalHtCents: Math.round(qty * unit),
  vatRateBps: vat,
  platformFee,
  isAdditional: false,
});

/**
 * Calcule un devis (REG-019 à REG-027). Fonction pure : aucune I/O, testable exhaustivement.
 * Ordre : tarif réglementé prioritaire → grille professionnelle → suppléments plafonnés → minimum → plafond → frais de service.
 */
export function computeQuote(tariff: TariffInput, rule: PlatformRuleInput | null, ctx: PricingContext): QuoteComputation {
  const vat = ctx.vatRateBps;
  const { hour, isWeekend } = localTimeParts(ctx.at, ctx.timeZone);
  const night = rule ? isNight(hour, rule.nightStartHour, rule.nightEndHour) : isNight(hour, 20, 7);
  const flags = { regulated: false, capped: false, night, weekend: isWeekend, minimumApplied: false };
  const items: QuoteLine[] = [];
  let priceType = tariff.priceType;

  const regulated = rule?.regulatedPriceCents != null && rule.regulatedLocationTypes.includes(ctx.locationType);
  if (regulated && rule?.regulatedPriceCents != null) {
    flags.regulated = true;
    priceType = 'FIXED';
    const ht = Math.round((rule.regulatedPriceCents * 10_000) / (10_000 + vat));
    items.push(line('SERVICE', `${ctx.serviceName} (tarif réglementé)`, 1, ht, vat));
    const surchargeBps = Math.max(night ? rule.maxNightSurchargeBps : 0, isWeekend ? rule.maxWeekendSurchargeBps : 0);
    if (surchargeBps > 0) {
      items.push(line(night ? 'NIGHT_SURCHARGE' : 'WEEKEND_SURCHARGE', night ? 'Majoration de nuit réglementée' : 'Majoration week-end / férié réglementée', 1, bps(ht, surchargeBps), vat));
    }
  } else {
    if (tariff.travelFeeCents > 0) items.push(line('TRAVEL', 'Frais de déplacement', 1, tariff.travelFeeCents, vat));
    items.push(line('SERVICE', ctx.serviceName, 1, tariff.basePriceCents, vat));
    const km = ctx.towDistanceKm ?? 0;
    const billableKm = Math.max(0, Math.ceil(km - tariff.includedKm));
    if (billableKm > 0 && tariff.perKmCents > 0) {
      items.push(line('DISTANCE', `Distance de remorquage (${billableKm} km au-delà de ${tariff.includedKm} km inclus)`, billableKm, tariff.perKmCents, vat));
    }
    for (const fee of tariff.extraFees ?? []) {
      if (fee.always) items.push(line('EXTRA', fee.label, 1, fee.amountCents, vat));
    }
    const base = items.reduce((s, i) => s + i.totalHtCents, 0);
    // Suppléments non cumulatifs : on retient le plus élevé, plafonné par la plateforme
    const nightBps = night ? Math.min(tariff.nightSurchargeBps, rule?.maxNightSurchargeBps ?? tariff.nightSurchargeBps) : 0;
    const weBps = isWeekend ? Math.min(tariff.weekendSurchargeBps, rule?.maxWeekendSurchargeBps ?? tariff.weekendSurchargeBps) : 0;
    if (nightBps > 0 || weBps > 0) {
      const useNight = nightBps >= weBps;
      items.push(line(useNight ? 'NIGHT_SURCHARGE' : 'WEEKEND_SURCHARGE', useNight ? 'Supplément de nuit' : 'Supplément week-end', 1, bps(base, useNight ? nightBps : weBps), vat));
    }
    let providerHt = items.reduce((s, i) => s + i.totalHtCents, 0);
    if (tariff.minimumCents > 0 && providerHt < tariff.minimumCents) {
      flags.minimumApplied = true;
      items.push(line('EXTRA', 'Complément minimum de facturation', 1, tariff.minimumCents - providerHt, vat));
      providerHt = tariff.minimumCents;
    }
    if (rule?.maxTotalCents != null) {
      const providerTtc = providerHt + items.reduce((s, i) => s + vatOf(i.totalHtCents, i.vatRateBps), 0);
      if (providerTtc > rule.maxTotalCents) {
        flags.capped = true;
        const targetHt = Math.round((rule.maxTotalCents * 10_000) / (10_000 + vat));
        items.push(line('EXTRA', 'Ajustement plafond tarifaire plateforme', 1, targetHt - providerHt, vat));
      }
    }
  }

  if (rule && rule.serviceFeeCents > 0) items.push(line('SERVICE_FEE', 'Frais de service plateforme', 1, rule.serviceFeeCents, 2000, true));

  return summarize(items, priceType, flags);
}

export function summarize(items: QuoteLine[], priceType: PriceType, flags: QuoteComputation['flags']): QuoteComputation {
  let providerHt = 0, providerVat = 0, feeHt = 0, feeVat = 0;
  for (const i of items) {
    const v = vatOf(i.totalHtCents, i.vatRateBps);
    if (i.platformFee) {
      feeHt += i.totalHtCents;
      feeVat += v;
    } else {
      providerHt += i.totalHtCents;
      providerVat += v;
    }
  }
  const subtotal = providerHt + feeHt;
  const vatTotal = providerVat + feeVat;
  return {
    priceType,
    items,
    subtotalHtCents: subtotal,
    vatCents: vatTotal,
    totalTtcCents: subtotal + vatTotal,
    providerHtCents: providerHt,
    providerVatCents: providerVat,
    platformFeeHtCents: feeHt,
    platformFeeVatCents: feeVat,
    flags,
  };
}

/**
 * Nouveau devis (CLI-007, parcours E) : reprend les lignes du devis courant et ajoute les lignes
 * supplémentaires justifiées (REG-023). Les lignes ajoutées sont marquées isAdditional.
 */
export function reviseQuote(
  current: QuoteLine[],
  additions: Array<{ kind: QuoteItemKind; label: string; quantity: number; unitPriceCents: number }>,
  vatRateBps: number,
  priceType: PriceType = 'FIXED',
): QuoteComputation {
  if (!additions.length) throw new Error('Un nouveau devis doit comporter au moins une ligne supplémentaire');
  const extra = additions.map((a) => {
    if (a.unitPriceCents < 0 || a.quantity <= 0) throw new Error('Ligne de devis invalide');
    return { ...line(a.kind, a.label, a.quantity, a.unitPriceCents, vatRateBps), isAdditional: true };
  });
  const kept = current.map((i) => ({ ...i, isAdditional: false }));
  return summarize([...kept, ...extra], priceType, { regulated: false, capped: false, night: false, weekend: false, minimumApplied: false });
}
