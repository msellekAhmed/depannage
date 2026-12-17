import { computeQuote, PlatformRuleInput, reviseQuote, TariffInput } from './pricing';

const tariff: TariffInput = {
  basePriceCents: 6000, travelFeeCents: 1500, perKmCents: 200, includedKm: 10, minimumCents: 0,
  nightSurchargeBps: 5000, weekendSurchargeBps: 2500, priceType: 'FIXED',
};
const rule: PlatformRuleInput = {
  maxTotalCents: null, maxNightSurchargeBps: 3000, maxWeekendSurchargeBps: 2500, regulatedPriceCents: null,
  regulatedLocationTypes: [], serviceFeeCents: 300, nightStartHour: 20, nightEndHour: 7,
};
// Mercredi 17/12/2026 14h Paris (13h UTC)
const weekdayAfternoon = new Date('2026-12-17T13:00:00Z');
const ctx = { serviceName: 'Démarrage batterie', vatRateBps: 2000, locationType: 'PUBLIC_ROAD' as const, at: weekdayAfternoon };

describe('Moteur de tarification', () => {
  it('calcule un devis simple en centimes avec TVA et frais de service', () => {
    const q = computeQuote(tariff, rule, ctx);
    expect(q.providerHtCents).toBe(7500);
    expect(q.providerVatCents).toBe(1500);
    expect(q.platformFeeHtCents).toBe(300);
    expect(q.totalTtcCents).toBe(7500 + 1500 + 300 + 60);
    expect(q.totalTtcCents).toBe(q.subtotalHtCents + q.vatCents);
    expect(q.items.every((i) => Number.isInteger(i.totalHtCents))).toBe(true);
  });

  it('facture les km au-delà de l’inclus pour un remorquage', () => {
    const q = computeQuote(tariff, rule, { ...ctx, towDistanceKm: 24.2 });
    const dist = q.items.find((i) => i.kind === 'DISTANCE')!;
    expect(dist.quantity).toBe(15);
    expect(dist.totalHtCents).toBe(3000);
  });

  it('plafonne le supplément de nuit au maximum plateforme', () => {
    const night = new Date('2026-12-17T22:30:00Z'); // 23h30 Paris
    const q = computeQuote(tariff, rule, { ...ctx, at: night });
    const s = q.items.find((i) => i.kind === 'NIGHT_SURCHARGE')!;
    expect(s.totalHtCents).toBe(Math.round(7500 * 0.3));
    expect(q.flags.night).toBe(true);
  });

  it('applique le supplément week-end', () => {
    const sat = new Date('2026-12-19T10:00:00Z');
    const q = computeQuote(tariff, rule, { ...ctx, at: sat });
    expect(q.items.find((i) => i.kind === 'WEEKEND_SURCHARGE')!.totalHtCents).toBe(1875);
  });

  it('applique le minimum de facturation', () => {
    const q = computeQuote({ ...tariff, basePriceCents: 1000, travelFeeCents: 0, minimumCents: 5000 }, rule, ctx);
    expect(q.providerHtCents).toBe(5000);
    expect(q.flags.minimumApplied).toBe(true);
  });

  it('respecte le plafond tarifaire plateforme', () => {
    const q = computeQuote(tariff, { ...rule, maxTotalCents: 6000 }, ctx);
    expect(q.flags.capped).toBe(true);
    expect(q.providerHtCents + q.providerVatCents).toBeLessThanOrEqual(6000);
  });

  it('le tarif réglementé est prioritaire (REG-025)', () => {
    const q = computeQuote(tariff, { ...rule, regulatedPriceCents: 13_200, regulatedLocationTypes: ['HIGHWAY'] }, { ...ctx, locationType: 'HIGHWAY' });
    expect(q.flags.regulated).toBe(true);
    expect(q.providerHtCents + q.providerVatCents).toBe(13_200);
    expect(q.items.some((i) => i.kind === 'TRAVEL')).toBe(false);
  });

  it('nouveau devis 90 € → 150 € : seules les lignes supplémentaires sont marquées (parcours E)', () => {
    const initial = computeQuote({ ...tariff, travelFeeCents: 0, basePriceCents: 7500 }, null, ctx);
    expect(initial.totalTtcCents).toBe(9000);
    const revised = reviseQuote(initial.items, [{ kind: 'PARTS', label: 'Batterie 70Ah', quantity: 1, unitPriceCents: 5000 }], 2000);
    expect(revised.totalTtcCents).toBe(15_000);
    expect(revised.items.filter((i) => i.isAdditional)).toHaveLength(1);
  });

  it('refuse un nouveau devis vide ou négatif', () => {
    expect(() => reviseQuote([], [], 2000)).toThrow();
    expect(() => reviseQuote([], [{ kind: 'EXTRA', label: 'x', quantity: 1, unitPriceCents: -1 }], 2000)).toThrow();
  });
});
