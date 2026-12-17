import { CommissionScope } from '@prisma/client';
import { bps, vatOf } from '../common/money';

export interface CommissionRuleLike {
  id: string;
  scope: CommissionScope;
  providerId: string | null;
  companyId: string | null;
  serviceId: string | null;
  rateBps: number;
  fixedCents: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

const PRIORITY: Record<CommissionScope, number> = { PROVIDER: 4, COMPANY: 3, CATEGORY: 2, DEFAULT: 1 };

/** Sélectionne la règle applicable à une date (ADM-005) : la plus spécifique, puis la plus récente. */
export function resolveCommissionRule(
  rules: CommissionRuleLike[],
  ctx: { providerId: string; companyId?: string | null; serviceId: string; at: Date },
): CommissionRuleLike | null {
  const applicable = rules.filter((r) => {
    if (r.effectiveFrom > ctx.at) return false;
    if (r.effectiveTo && r.effectiveTo <= ctx.at) return false;
    switch (r.scope) {
      case 'PROVIDER': return r.providerId === ctx.providerId && (!r.serviceId || r.serviceId === ctx.serviceId);
      case 'COMPANY': return !!ctx.companyId && r.companyId === ctx.companyId && (!r.serviceId || r.serviceId === ctx.serviceId);
      case 'CATEGORY': return r.serviceId === ctx.serviceId;
      case 'DEFAULT': return true;
    }
  });
  applicable.sort((a, b) => PRIORITY[b.scope] - PRIORITY[a.scope] || b.effectiveFrom.getTime() - a.effectiveFrom.getTime());
  return applicable[0] ?? null;
}

export interface Settlement {
  commissionHtCents: number;
  commissionVatCents: number;
  /** Montant prélevé par la plateforme sur le paiement (frais de service TTC + commission TTC) */
  applicationFeeCents: number;
  /** Montant reversé au professionnel */
  payoutCents: number;
}

/**
 * Ventilation financière d'un paiement (REG-028 à REG-031, DEP-008).
 * Assiette = HT de la prestation professionnelle. Commission plafonnée à l'assiette.
 * Les frais du prestataire de paiement sont supportés par la plateforme et suivis séparément.
 */
export function computeSettlement(input: {
  providerHtCents: number;
  providerVatCents: number;
  platformFeeHtCents: number;
  platformFeeVatCents: number;
  rateBps: number;
  fixedCents: number;
  commissionVatRateBps?: number;
}): Settlement {
  const commissionHt = Math.min(input.providerHtCents, bps(input.providerHtCents, input.rateBps) + input.fixedCents);
  const commissionVat = vatOf(commissionHt, input.commissionVatRateBps ?? 2000);
  const providerTtc = input.providerHtCents + input.providerVatCents;
  const applicationFee = input.platformFeeHtCents + input.platformFeeVatCents + commissionHt + commissionVat;
  return {
    commissionHtCents: commissionHt,
    commissionVatCents: commissionVat,
    applicationFeeCents: applicationFee,
    payoutCents: providerTtc - commissionHt - commissionVat,
  };
}

/** Régularisation au prorata en cas de remboursement (REG-034). */
export function commissionReversalFor(refundCents: number, paymentCents: number, commissionCents: number, alreadyReversed: number): number {
  if (paymentCents <= 0) return 0;
  const target = Math.round((commissionCents * refundCents) / paymentCents);
  return Math.max(0, Math.min(target, commissionCents - alreadyReversed));
}
