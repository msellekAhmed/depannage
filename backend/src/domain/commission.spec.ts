import { commissionReversalFor, computeSettlement, resolveCommissionRule } from './commission';

const d = (s: string) => new Date(s);
const rules = [
  { id: 'default', scope: 'DEFAULT' as const, providerId: null, companyId: null, serviceId: null, rateBps: 1500, fixedCents: 0, effectiveFrom: d('2026-01-01'), effectiveTo: null },
  { id: 'default-old', scope: 'DEFAULT' as const, providerId: null, companyId: null, serviceId: null, rateBps: 1000, fixedCents: 0, effectiveFrom: d('2025-01-01'), effectiveTo: d('2026-01-01') },
  { id: 'towing', scope: 'CATEGORY' as const, providerId: null, companyId: null, serviceId: 'svc-tow', rateBps: 1200, fixedCents: 0, effectiveFrom: d('2026-01-01'), effectiveTo: null },
  { id: 'company', scope: 'COMPANY' as const, providerId: null, companyId: 'co-1', serviceId: null, rateBps: 1100, fixedCents: 0, effectiveFrom: d('2026-01-01'), effectiveTo: null },
  { id: 'pro', scope: 'PROVIDER' as const, providerId: 'p-vip', companyId: null, serviceId: null, rateBps: 800, fixedCents: 100, effectiveFrom: d('2026-06-01'), effectiveTo: null },
];

describe('Commissions (ADM-005, REG-028→034)', () => {
  it('résout la règle la plus spécifique à date', () => {
    expect(resolveCommissionRule(rules, { providerId: 'p1', serviceId: 'svc-bat', at: d('2026-03-01') })!.id).toBe('default');
    expect(resolveCommissionRule(rules, { providerId: 'p1', serviceId: 'svc-tow', at: d('2026-03-01') })!.id).toBe('towing');
    expect(resolveCommissionRule(rules, { providerId: 'p1', companyId: 'co-1', serviceId: 'svc-tow', at: d('2026-03-01') })!.id).toBe('company');
    expect(resolveCommissionRule(rules, { providerId: 'p-vip', serviceId: 'svc-tow', at: d('2026-07-01') })!.id).toBe('pro');
  });

  it('respecte les dates d’effet (pas de rétroactivité)', () => {
    expect(resolveCommissionRule(rules, { providerId: 'p1', serviceId: 'svc-bat', at: d('2025-06-01') })!.id).toBe('default-old');
    expect(resolveCommissionRule(rules, { providerId: 'p-vip', serviceId: 'svc-bat', at: d('2026-05-01') })!.id).toBe('default');
  });

  it('ventile exactement un paiement (T16/T17)', () => {
    const s = computeSettlement({ providerHtCents: 7500, providerVatCents: 1500, platformFeeHtCents: 300, platformFeeVatCents: 60, rateBps: 1500, fixedCents: 0 });
    expect(s.commissionHtCents).toBe(1125);
    expect(s.commissionVatCents).toBe(225);
    expect(s.applicationFeeCents).toBe(360 + 1125 + 225);
    expect(s.payoutCents).toBe(9000 - 1350);
    // Conservation des montants : total payé = reversement + prélèvement plateforme
    expect(s.payoutCents + s.applicationFeeCents).toBe(9360);
  });

  it('régularise la commission au prorata du remboursement (T18)', () => {
    expect(commissionReversalFor(4680, 9360, 1125, 0)).toBe(563);
    expect(commissionReversalFor(9360, 9360, 1125, 563)).toBe(562);
  });
});
