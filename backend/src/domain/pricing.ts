import { LocationType, PriceType, QuoteItemKind } from '@prisma/client';
import { bps, vatOf } from '../common/money';

/**
 * Tarification — modèle « prix libre, règlement sur place » :
 *  - la plateforme ne prélève aucun frais ni commission ;
 *  - les règles administrées (ADM-004) servent à calculer un prix de référence ;
 *  - le client voit une ESTIMATION (fourchette) avant de confirmer ;
 *  - le professionnel reçoit un PRIX RECOMMANDÉ et annonce librement le sien en acceptant ;
 *  - tout supplément sur place passe par un nouveau devis accepté par le client ;
 *  - le client règle le professionnel directement (espèces) à la fin de l'intervention.
 * Tous les montants présentés aux utilisateurs sont TTC, en centimes entiers.
 */

/** Grille de référence (issue de la règle plateforme). */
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

/** Règle plateforme (plafonds, tarifs réglementés, horaires de nuit). */
export interface PlatformRuleInput {
  maxTotalCents?: number | null;
  maxNightSurchargeBps: number;
  maxWeekendSurchargeBps: number;
  /** Prix TTC réglementé (REG-025) */
  regulatedPriceCents?: number | null;
  regulatedLocationTypes: LocationType[];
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
  isAdditional: boolean;
}

export interface QuoteComputation {
  priceType: PriceType;
  items: QuoteLine[];
  subtotalHtCents: number;
  vatCents: number;
  totalTtcCents: number;
  flags: { regulated: boolean; capped: boolean; night: boolean; weekend: boolean; minimumApplied: boolean };
}

export interface PriceEstimate {
  /** Prix recommandé au professionnel (TTC, arrondi à l'euro) */
  recommendedCents: number;
  /** Fourchette présentée au client (TTC, arrondie à 5 €) */
  minCents: number;
  maxCents: number;
  /** Plafond éventuel : le professionnel ne peut pas annoncer plus */
  maxAllowedCents: number | null;
  regulated: boolean;
  priceType: PriceType;
  flags: QuoteComputation['flags'];
}

const NO_FLAGS: QuoteComputation['flags'] = { regulated: false, capped: false, night: false, weekend: false, minimumApplied: false };

export function localTimeParts(at: Date, timeZone = 'Europe/Paris') {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(at);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  return { hour, isWeekend: wd === 'Sat' || wd === 'Sun' };
}

export function isNight(hour: number, start: number, end: number): boolean {
  return start > end ? hour >= start || hour < end : hour >= start && hour < end;
}

const line = (kind: QuoteItemKind, label: string, qty: number, unit: number, vat: number): QuoteLine => ({
  kind,
  label,
  quantity: qty,
  unitPriceCents: unit,
  totalHtCents: Math.round(qty * unit),
  vatRateBps: vat,
  isAdditional: false,
});

/** Partie HT d'un montant TTC. */
export const htOf = (ttcCents: number, vatRateBps: number) => Math.round((ttcCents * 10_000) / (10_000 + vatRateBps));

/**
 * Prix de référence (REG-019 à REG-027) calculé à partir de la règle plateforme. Fonction pure.
 * Ordre : tarif réglementé prioritaire → grille → suppléments plafonnés → minimum → plafond.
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
    const ht = htOf(rule.regulatedPriceCents, vat);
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
    let ht = items.reduce((s, i) => s + i.totalHtCents, 0);
    if (tariff.minimumCents > 0 && ht < tariff.minimumCents) {
      flags.minimumApplied = true;
      items.push(line('EXTRA', 'Complément minimum de facturation', 1, tariff.minimumCents - ht, vat));
      ht = tariff.minimumCents;
    }
    if (rule?.maxTotalCents != null) {
      const ttc = ht + items.reduce((s, i) => s + vatOf(i.totalHtCents, i.vatRateBps), 0);
      if (ttc > rule.maxTotalCents) {
        flags.capped = true;
        items.push(line('EXTRA', 'Ajustement au plafond tarifaire', 1, htOf(rule.maxTotalCents, vat) - ht, vat));
      }
    }
  }
  return summarize(items, priceType, flags);
}

export function summarize(items: QuoteLine[], priceType: PriceType, flags: QuoteComputation['flags']): QuoteComputation {
  const subtotal = items.reduce((s, i) => s + i.totalHtCents, 0);
  const vatTotal = items.reduce((s, i) => s + vatOf(i.totalHtCents, i.vatRateBps), 0);
  return { priceType, items, subtotalHtCents: subtotal, vatCents: vatTotal, totalTtcCents: subtotal + vatTotal, flags };
}

const roundTo = (cents: number, step: number, mode: 'floor' | 'ceil' | 'round') => Math[mode](cents / step) * step;

/**
 * Pas d'arrondi des montants affichés, selon leur ordre de grandeur (toutes devises) :
 * 5 unités jusqu'à 200, 10 jusqu'à 1 000, 50 au-delà (ex. 85–100 €, 380–420 MAD, 1 450–1 700 MAD).
 */
export const priceStep = (cents: number) => (cents < 20_000 ? 500 : cents < 100_000 ? 1_000 : 5_000);

/**
 * Estimation client et prix recommandé au professionnel à partir du prix de référence.
 * Fourchette = référence ± écart (paramètre administrable), arrondie (5, 10 ou 50 unités), bornée par le plafond.
 * Tarif réglementé : pas de fourchette, le prix est celui fixé par la réglementation.
 */
export function estimateFromReference(ref: QuoteComputation, opts: { spreadBps: number; maxTotalCents?: number | null }): PriceEstimate {
  const cap = opts.maxTotalCents ?? null;
  if (ref.flags.regulated) {
    return { recommendedCents: ref.totalTtcCents, minCents: ref.totalTtcCents, maxCents: ref.totalTtcCents, maxAllowedCents: ref.totalTtcCents, regulated: true, priceType: 'FIXED', flags: ref.flags };
  }
  let recommended = Math.max(100, roundTo(ref.totalTtcCents, 100, 'round'));
  if (cap != null) recommended = Math.min(recommended, cap);
  const step = priceStep(recommended);
  let min = Math.max(500, roundTo(bps(recommended, 10_000 - opts.spreadBps), step, 'floor'));
  let max = roundTo(bps(recommended, 10_000 + opts.spreadBps), step, 'ceil');
  if (cap != null) max = Math.min(max, cap);
  min = Math.min(min, recommended);
  max = Math.max(max, recommended);
  return { recommendedCents: recommended, minCents: min, maxCents: max, maxAllowedCents: cap, regulated: false, priceType: ref.priceType, flags: ref.flags };
}

/** Devis d'une ligne correspondant au prix TTC librement annoncé par le professionnel. */
export function announcedQuote(serviceName: string, totalTtcCents: number, vatRateBps: number, priceType: PriceType = 'FIXED'): QuoteComputation {
  if (!Number.isInteger(totalTtcCents) || totalTtcCents <= 0) throw new Error('Prix invalide');
  const ht = htOf(totalTtcCents, vatRateBps);
  return {
    priceType,
    items: [{ ...line('SERVICE', serviceName, 1, ht, vatRateBps) }],
    subtotalHtCents: ht,
    vatCents: totalTtcCents - ht,
    totalTtcCents,
    flags: NO_FLAGS,
  };
}

/**
 * Nouveau devis sur place (CLI-007, parcours E) : reprend les lignes du devis accepté et ajoute les
 * lignes supplémentaires justifiées (REG-023), saisies en TTC par le professionnel.
 */
export function reviseQuote(
  current: { items: QuoteLine[]; totalTtcCents: number },
  additions: Array<{ kind: QuoteItemKind; label: string; quantity: number; unitPriceCents: number }>,
  vatRateBps: number,
  priceType: PriceType = 'FIXED',
): QuoteComputation {
  if (!additions.length) throw new Error('Un nouveau devis doit comporter au moins une ligne supplémentaire');
  let addedTtc = 0;
  const extra = additions.map((a) => {
    if (a.unitPriceCents < 0 || a.quantity <= 0) throw new Error('Ligne de devis invalide');
    const ttc = Math.round(a.quantity * a.unitPriceCents);
    addedTtc += ttc;
    const ht = htOf(ttc, vatRateBps);
    return { kind: a.kind, label: a.label, quantity: a.quantity, unitPriceCents: htOf(a.unitPriceCents, vatRateBps), totalHtCents: ht, vatRateBps, isAdditional: true };
  });
  const items = [...current.items.map((i) => ({ ...i, isAdditional: false })), ...extra];
  const total = current.totalTtcCents + addedTtc;
  const subtotal = items.reduce((s, i) => s + i.totalHtCents, 0);
  return { priceType, items, subtotalHtCents: subtotal, vatCents: total - subtotal, totalTtcCents: total, flags: NO_FLAGS };
}

export type ApproxPriceBasis = 'REGULATED' | 'REFERENCE' | 'HISTORY';

/**
 * Fourchette de prix affichée pour chaque dépanneur sur la carte : fourchette de l'estimation (règles
 * administrées, devise du pays) ajustée selon ses habitudes (moyenne prix encaissé / prix recommandé de ses
 * dernières missions), bornée à ±25 %, arrondie et plafonnée. Tarif réglementé : prix unique fixé par la loi.
 * `cents` : milieu de fourchette (prix approximatif).
 */
export function providerApproxPrice(
  est: Pick<PriceEstimate, 'recommendedCents' | 'minCents' | 'maxCents' | 'maxAllowedCents' | 'regulated'>,
  history: { ratio: number; count: number } | null,
): { cents: number; minCents: number; maxCents: number; basis: ApproxPriceBasis } {
  if (est.regulated) return { cents: est.recommendedCents, minCents: est.recommendedCents, maxCents: est.recommendedCents, basis: 'REGULATED' };
  const useHistory = !!history && history.count >= 1 && Number.isFinite(history.ratio);
  const ratio = useHistory ? Math.min(1.25, Math.max(0.75, history!.ratio)) : 1;
  const cap = (c: number) => (est.maxAllowedCents != null ? Math.min(c, est.maxAllowedCents) : c);
  const step = priceStep(est.recommendedCents * ratio);
  const cents = cap(useHistory ? Math.max(500, roundTo(est.recommendedCents * ratio, step, 'round')) : est.recommendedCents);
  let minCents = useHistory ? Math.max(500, roundTo(est.minCents * ratio, step, 'floor')) : est.minCents;
  let maxCents = cap(useHistory ? roundTo(est.maxCents * ratio, step, 'ceil') : est.maxCents);
  minCents = Math.min(minCents, cents);
  maxCents = Math.max(maxCents, cents);
  return { cents, minCents, maxCents, basis: useHistory ? 'HISTORY' : 'REFERENCE' };
}
