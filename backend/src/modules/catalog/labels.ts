import { BreakdownCategory } from '@prisma/client';

export const CATEGORY_LABELS: Record<BreakdownCategory, string> = {
  BATTERY: 'Batterie déchargée',
  FLAT_TIRE: 'Pneu crevé',
  ENGINE: 'Panne moteur',
  NO_START: 'Véhicule qui ne démarre plus',
  ACCIDENT: 'Accident ou véhicule immobilisé',
  OUT_OF_FUEL: 'Panne de carburant',
  WRONG_FUEL: 'Erreur de carburant',
  KEYS_LOCKED: 'Clés bloquées dans le véhicule',
  OTHER: 'Autre problème',
};

export const PRESET_MESSAGES: Record<string, string> = {
  WAITING_ENTRANCE: 'Je vous attends à l’entrée.',
  IN_PARKING: 'Je suis dans le parking.',
  BREAKDOWN_DETAILS: 'Voici des précisions sur la panne.',
  CANNOT_FIND_VEHICLE: 'Je ne trouve pas votre véhicule.',
  ON_MY_WAY: 'Je suis en route.',
  ARRIVING_SOON: 'J’arrive dans quelques minutes.',
};
