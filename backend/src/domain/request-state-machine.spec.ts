import { RequestStatus } from '@prisma/client';
import { canTransition, NOMINAL_TRANSITIONS } from './request-state-machine';

describe('Machine à états des interventions (§20)', () => {
  it('autorise toutes les transitions du tableau nominal', () => {
    for (const [from, tos] of Object.entries(NOMINAL_TRANSITIONS)) {
      for (const to of tos!) expect(canTransition(from as RequestStatus, to, 'SYSTEM')).toBe(true);
    }
  });

  it('interdit SEARCHING → COMPLETED', () => {
    for (const actor of ['CUSTOMER', 'PROVIDER', 'ADMIN', 'SYSTEM'] as const) {
      expect(canTransition('SEARCHING', 'COMPLETED', actor)).toBe(false);
    }
  });

  it('COMPLETED est final : règlement en espèces, aucune étape de paiement en ligne', () => {
    expect(NOMINAL_TRANSITIONS.COMPLETED).toBeUndefined();
    for (const to of ['SEARCHING', 'IN_PROGRESS', 'CANCELLED', 'FAILED'] as const) expect(canTransition('COMPLETED', to, 'ADMIN')).toBe(false);
  });

  it('interdit les sauts d’étape (ACCEPTED → IN_PROGRESS, DIAGNOSIS → COMPLETED)', () => {
    expect(canTransition('ACCEPTED', 'IN_PROGRESS', 'PROVIDER')).toBe(false);
    expect(canTransition('DIAGNOSIS', 'COMPLETED', 'PROVIDER')).toBe(false);
    expect(canTransition('AWAITING_APPROVAL', 'IN_PROGRESS', 'PROVIDER')).toBe(false);
  });

  it('annulation : client avant attribution et après (REG-046/047), jamais un état terminal', () => {
    expect(canTransition('SEARCHING', 'CANCELLED', 'CUSTOMER')).toBe(true);
    expect(canTransition('EN_ROUTE', 'CANCELLED', 'CUSTOMER')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'CANCELLED', 'CUSTOMER')).toBe(false);
    expect(canTransition('COMPLETED', 'CANCELLED', 'ADMIN')).toBe(false);
    expect(canTransition('SEARCHING', 'CANCELLED', 'PROVIDER')).toBe(false);
  });

  it('échec réservé au professionnel / admin pendant la mission (REG-048)', () => {
    expect(canTransition('ARRIVED', 'FAILED', 'PROVIDER')).toBe(true);
    expect(canTransition('ARRIVED', 'FAILED', 'CUSTOMER')).toBe(false);
    expect(canTransition('SEARCHING', 'FAILED', 'PROVIDER')).toBe(false);
  });

  it('litige : ouverture après clôture, résolution par l’admin uniquement', () => {
    expect(canTransition('COMPLETED', 'DISPUTED', 'CUSTOMER')).toBe(true);
    expect(canTransition('DISPUTED', 'COMPLETED', 'CUSTOMER')).toBe(false);
    expect(canTransition('DISPUTED', 'COMPLETED', 'ADMIN')).toBe(true);
  });
});
