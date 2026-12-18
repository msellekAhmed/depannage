import { RequestStatus as S } from '@prisma/client';

/**
 * Machine à états du cycle de vie d'une intervention (§19–20).
 * - Transitions « nominales » : tableau du cahier des charges.
 * - Transitions « contrôlées » : annulation, échec, litige — réservées à certains acteurs.
 * Toute autre transition est refusée (ex. SEARCHING → COMPLETED interdit).
 * Le règlement se fait en espèces au professionnel : COMPLETED est l'état final d'une intervention réussie.
 */
export const NOMINAL_TRANSITIONS: Readonly<Partial<Record<S, readonly S[]>>> = {
  DRAFT: ['PENDING'],
  PENDING: ['SEARCHING'],
  SEARCHING: ['OFFERED'],
  OFFERED: ['ACCEPTED', 'SEARCHING'],
  ACCEPTED: ['EN_ROUTE'],
  EN_ROUTE: ['ARRIVED'],
  ARRIVED: ['DIAGNOSIS'],
  DIAGNOSIS: ['AWAITING_APPROVAL', 'IN_PROGRESS'],
  // Extension documentée : refus du nouveau devis → retour au diagnostic (prestation initiale ou échec)
  AWAITING_APPROVAL: ['APPROVED', 'DIAGNOSIS'],
  APPROVED: ['IN_PROGRESS'],
  IN_PROGRESS: ['COMPLETED'],
};

export type Actor = 'CUSTOMER' | 'PROVIDER' | 'ADMIN' | 'SYSTEM';

/** Statuts depuis lesquels une annulation est possible, par acteur (REG-046/047). */
const CANCELLABLE: Record<Actor, readonly S[]> = {
  CUSTOMER: ['DRAFT', 'PENDING', 'SEARCHING', 'OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL'],
  PROVIDER: [],
  ADMIN: ['DRAFT', 'PENDING', 'SEARCHING', 'OFFERED', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'DISPUTED'],
  SYSTEM: ['PENDING', 'SEARCHING', 'OFFERED'],
};
/** Échec / impossibilité d'intervention (REG-048/049). */
const FAILABLE: readonly S[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];
/** Ouverture d'un litige. */
const DISPUTABLE: readonly S[] = ['COMPLETED', 'FAILED', 'CANCELLED'];
/** Résolution d'un litige (administrateur uniquement). */
const DISPUTE_RESOLUTION: readonly S[] = ['COMPLETED', 'CANCELLED', 'FAILED'];

export const TERMINAL: readonly S[] = ['COMPLETED', 'CANCELLED', 'FAILED'];
export const ACTIVE_MISSION: readonly S[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'DIAGNOSIS', 'AWAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'];

export function canTransition(from: S, to: S, actor: Actor): boolean {
  if (to === 'CANCELLED') return CANCELLABLE[actor].includes(from);
  if (to === 'FAILED') return (actor === 'PROVIDER' || actor === 'ADMIN') && FAILABLE.includes(from);
  if (to === 'DISPUTED') return (actor === 'CUSTOMER' || actor === 'PROVIDER' || actor === 'ADMIN') && DISPUTABLE.includes(from);
  if (from === 'DISPUTED') return actor === 'ADMIN' && DISPUTE_RESOLUTION.includes(to);
  return NOMINAL_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: S, to: S, actor: Actor): void {
  if (!canTransition(from, to, actor)) {
    const err = new Error(`Transition interdite : ${from} → ${to} (${actor})`);
    (err as Error & { code: string }).code = 'INVALID_TRANSITION';
    throw err;
  }
}
