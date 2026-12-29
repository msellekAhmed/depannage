import { announcedQuote, computeQuote, estimateFromReference, PlatformRuleInput, priceStep, providerApproxPrice, reviseQuote, TariffInput } from './pricing';

const tariff: TariffInput = {
  basePriceCents: 6000, travelFeeCents: 1500, perKmCents: 200, includedKm: 10, minimumCents: 0,
  nightSurchargeBps: 5000, weekendSurchargeBps: 2500, priceType: 'FIXED',
};
const rule: PlatformRuleInput = {
  maxTotalCents: null, maxNightSurchargeBps: 3000, maxWeekendSurchargeBps: 2500, regulatedPriceCents: null,
  regulatedLocationTypes: [], nightStartHour: 20, nightEndHour: 7,
};
// Mercredi 17/12/2026 14h Paris (13h UTC)
const weekdayAfternoon = new Date('2026-12-17T13:00:00Z');
const ctx = { serviceName: 'Démarrage batterie', vatRateBps: 2000, locationType: 'PUBLIC_ROAD' as const, at: weekdayAfternoon };

describe('Prix de référence (règles administrées)', () => {
  it('calcule un prix de référence en centimes, sans aucun frais de plateforme', () => {
    const q = computeQuote(tariff, rule, ctx);
    expect(q.subtotalHtCents).toBe(7500);
    expect(q.vatCents).toBe(1500);
    expect(q.totalTtcCents).toBe(9000);
    expect(q.items.every((i) => Number.isInteger(i.totalHtCents))).toBe(true);
    expect(q.items.map((i) => i.kind)).not.toContain('SERVICE_FEE');
  });

  it('compte les km au-delà de l’inclus pour un remorquage', () => {
    const q = computeQuote(tariff, rule, { ...ctx, towDistanceKm: 24.2 });
    const dist = q.items.find((i) => i.kind === 'DISTANCE')!;
    expect(dist.quantity).toBe(15);
    expect(dist.totalHtCents).toBe(3000);
  });

  it('plafonne le supplément de nuit au maximum plateforme', () => {
    const night = new Date('2026-12-17T22:30:00Z'); // 23h30 Paris
    const q = computeQuote(tariff, rule, { ...ctx, at: night });
    expect(q.items.find((i) => i.kind === 'NIGHT_SURCHARGE')!.totalHtCents).toBe(Math.round(7500 * 0.3));
    expect(q.flags.night).toBe(true);
  });

  it('applique le supplément week-end', () => {
    const sat = new Date('2026-12-19T10:00:00Z');
    const q = computeQuote(tariff, rule, { ...ctx, at: sat });
    expect(q.items.find((i) => i.kind === 'WEEKEND_SURCHARGE')!.totalHtCents).toBe(1875);
  });

  it('applique le minimum', () => {
    const q = computeQuote({ ...tariff, basePriceCents: 1000, travelFeeCents: 0, minimumCents: 5000 }, rule, ctx);
    expect(q.subtotalHtCents).toBe(5000);
    expect(q.flags.minimumApplied).toBe(true);
  });

  it('respecte le plafond tarifaire', () => {
    const q = computeQuote(tariff, { ...rule, maxTotalCents: 6000 }, ctx);
    expect(q.flags.capped).toBe(true);
    expect(q.totalTtcCents).toBeLessThanOrEqual(6000);
  });

  it('le tarif réglementé est prioritaire (REG-025)', () => {
    const q = computeQuote(tariff, { ...rule, regulatedPriceCents: 13_200, regulatedLocationTypes: ['HIGHWAY'] }, { ...ctx, locationType: 'HIGHWAY' });
    expect(q.flags.regulated).toBe(true);
    expect(q.totalTtcCents).toBe(13_200);
    expect(q.items.some((i) => i.kind === 'TRAVEL')).toBe(false);
  });
});

describe('Estimation client et prix recommandé au professionnel', () => {
  it('fourchette ±15 % arrondie à 5 € autour du prix recommandé', () => {
    const e = estimateFromReference(computeQuote(tariff, rule, ctx), { spreadBps: 1500 });
    expect(e.recommendedCents).toBe(9000);
    expect(e.minCents).toBe(7500); // 76,50 € → 75 €
    expect(e.maxCents).toBe(10_500); // 103,50 € → 105 €
    expect(e.regulated).toBe(false);
    expect(e.maxAllowedCents).toBeNull();
  });

  it('borne la fourchette et la recommandation par le plafond', () => {
    const e = estimateFromReference(computeQuote(tariff, rule, ctx), { spreadBps: 1500, maxTotalCents: 9500 });
    expect(e.maxCents).toBe(9500);
    expect(e.maxAllowedCents).toBe(9500);
    expect(e.minCents).toBeLessThanOrEqual(e.recommendedCents);
  });

  it('tarif réglementé : prix unique, pas de fourchette', () => {
    const q = computeQuote(tariff, { ...rule, regulatedPriceCents: 13_200, regulatedLocationTypes: ['HIGHWAY'] }, { ...ctx, locationType: 'HIGHWAY' });
    const e = estimateFromReference(q, { spreadBps: 1500 });
    expect([e.minCents, e.recommendedCents, e.maxCents, e.maxAllowedCents]).toEqual([13_200, 13_200, 13_200, 13_200]);
  });
});

describe('Prix annoncé et nouveau devis', () => {
  it('le prix annoncé par le professionnel est repris au centime près', () => {
    const q = announcedQuote('Démarrage batterie', 8500, 2000);
    expect(q.totalTtcCents).toBe(8500);
    expect(q.subtotalHtCents + q.vatCents).toBe(8500);
    expect(() => announcedQuote('x', 0, 2000)).toThrow();
  });

  it('nouveau devis 90 € → 150 € : seules les lignes supplémentaires sont marquées (parcours E)', () => {
    const initial = announcedQuote('Démarrage batterie', 9000, 2000);
    const revised = reviseQuote(initial, [{ kind: 'PARTS', label: 'Batterie 70Ah', quantity: 1, unitPriceCents: 6000 }], 2000);
    expect(revised.totalTtcCents).toBe(15_000);
    expect(revised.items.filter((i) => i.isAdditional)).toHaveLength(1);
  });

  it('refuse un nouveau devis vide ou négatif', () => {
    const initial = announcedQuote('x', 1000, 2000);
    expect(() => reviseQuote(initial, [], 2000)).toThrow();
    expect(() => reviseQuote(initial, [{ kind: 'EXTRA', label: 'x', quantity: 1, unitPriceCents: -1 }], 2000)).toThrow();
  });
});

describe('Fourchette de prix par dépanneur (carte)', () => {
  const est = { recommendedCents: 10_200, minCents: 8_500, maxCents: 12_000, maxAllowedCents: 60_000, regulated: false };
  it('sans historique : fourchette de l’estimation', () => {
    expect(providerApproxPrice(est, null)).toEqual({ cents: 10_200, minCents: 8_500, maxCents: 12_000, basis: 'REFERENCE' });
    expect(providerApproxPrice(est, { ratio: 0.9, count: 0 })).toEqual({ cents: 10_200, minCents: 8_500, maxCents: 12_000, basis: 'REFERENCE' });
  });
  it('avec historique : fourchette ajustée et arrondie à 5 €', () => {
    expect(providerApproxPrice(est, { ratio: 0.95, count: 3 })).toEqual({ cents: 9_500, minCents: 8_000, maxCents: 11_500, basis: 'HISTORY' });
  });
  it('écart borné à ±25 % et plafond respecté', () => {
    expect(providerApproxPrice(est, { ratio: 3, count: 2 })).toMatchObject({ cents: 13_000, maxCents: 15_000 });
    expect(providerApproxPrice(est, { ratio: 0.1, count: 2 })).toMatchObject({ cents: 7_500, minCents: 6_000 });
    expect(providerApproxPrice({ ...est, maxAllowedCents: 11_000 }, { ratio: 1.2, count: 2 })).toMatchObject({ cents: 11_000, maxCents: 11_000 });
  });
  it('tarif réglementé : prix unique', () => {
    expect(providerApproxPrice({ ...est, recommendedCents: 14_950, regulated: true }, { ratio: 0.8, count: 5 })).toEqual({ cents: 14_950, minCents: 14_950, maxCents: 14_950, basis: 'REGULATED' });
  });
  it('dirhams : montants arrondis à 10 MAD', () => {
    const mad = { recommendedCents: 40_800, minCents: 34_000, maxCents: 47_000, maxAllowedCents: null, regulated: false };
    const r = providerApproxPrice(mad, { ratio: 1.1, count: 4 });
    expect(r).toEqual({ cents: 45_000, minCents: 37_000, maxCents: 52_000, basis: 'HISTORY' });
    expect([r.minCents, r.cents, r.maxCents].every((c) => c % 1_000 === 0)).toBe(true);
  });
});

describe('Pas d’arrondi selon le montant', () => {
  it('5, 10 ou 50 unités', () => {
    expect([priceStep(9_500), priceStep(40_800), priceStep(150_000)]).toEqual([500, 1_000, 5_000]);
  });
  it('estimation en dirhams arrondie à 10 MAD', () => {
    const ref = announcedQuote('Remorquage', 40_800, 2000);
    const e = estimateFromReference(ref, { spreadBps: 1500 });
    expect(e).toMatchObject({ recommendedCents: 40_800, minCents: 34_000, maxCents: 47_000 });
  });
});
