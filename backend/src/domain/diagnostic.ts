import { BreakdownCategory, Motorisation } from '@prisma/client';

export interface DiagnosticQuestion {
  id: string;
  label: string;
  type: 'boolean' | 'choice';
  choices?: string[];
}

/** Questionnaires par catégorie (CLI-003 étape 3) — orientation, pas de diagnostic définitif. */
export const DIAGNOSTIC_QUESTIONS: Record<BreakdownCategory, DiagnosticQuestion[]> = {
  BATTERY: [
    { id: 'dashboard_lights', label: 'Le tableau de bord s’allume-t-il ?', type: 'boolean' },
    { id: 'engine_cranks', label: 'Le moteur tente-t-il de démarrer ?', type: 'boolean' },
    { id: 'is_electric', label: 'Le véhicule est-il électrique ?', type: 'boolean' },
    { id: 'battery_accessible', label: 'La batterie est-elle accessible ?', type: 'boolean' },
  ],
  FLAT_TIRE: [
    { id: 'has_spare', label: 'Disposez-vous d’une roue de secours ?', type: 'boolean' },
    { id: 'has_antitheft_key', label: 'Avez-vous la clé antivol des roues ?', type: 'boolean' },
    { id: 'tires_count', label: 'Combien de pneus sont endommagés ?', type: 'choice', choices: ['1', '2 ou plus'] },
  ],
  ENGINE: [
    { id: 'warning_light', label: 'Un voyant moteur est-il allumé ?', type: 'boolean' },
    { id: 'smoke', label: 'Observez-vous de la fumée ?', type: 'boolean' },
    { id: 'can_drive', label: 'Le véhicule peut-il encore rouler ?', type: 'boolean' },
  ],
  NO_START: [
    { id: 'dashboard_lights', label: 'Le tableau de bord s’allume-t-il ?', type: 'boolean' },
    { id: 'engine_cranks', label: 'Le moteur tente-t-il de démarrer ?', type: 'boolean' },
    { id: 'fuel_level_ok', label: 'Le niveau de carburant est-il suffisant ?', type: 'boolean' },
  ],
  ACCIDENT: [
    { id: 'injured', label: 'Y a-t-il des blessés ? (si oui, appelez le 112)', type: 'boolean' },
    { id: 'can_drive', label: 'Le véhicule peut-il rouler ?', type: 'boolean' },
    { id: 'blocking_traffic', label: 'Le véhicule gêne-t-il la circulation ?', type: 'boolean' },
  ],
  OUT_OF_FUEL: [
    { id: 'fuel_type', label: 'Type de carburant', type: 'choice', choices: ['Essence', 'Diesel', 'GPL'] },
  ],
  WRONG_FUEL: [
    { id: 'engine_started', label: 'Avez-vous démarré le moteur après le plein ?', type: 'boolean' },
    { id: 'liters', label: 'Quantité approximative', type: 'choice', choices: ['< 10 L', '10–30 L', '> 30 L'] },
  ],
  KEYS_LOCKED: [
    { id: 'keys_visible', label: 'Les clés sont-elles visibles dans le véhicule ?', type: 'boolean' },
    { id: 'child_or_animal', label: 'Un enfant ou un animal est-il enfermé ? (si oui, appelez le 112)', type: 'boolean' },
  ],
  OTHER: [{ id: 'can_drive', label: 'Le véhicule peut-il rouler ?', type: 'boolean' }],
};

/**
 * Suggère les codes de prestation pertinents à partir de la catégorie et des réponses.
 * Le client reste libre de choisir parmi les prestations compatibles.
 */
export function suggestServices(category: BreakdownCategory, answers: Record<string, unknown>, motorisation?: Motorisation): string[] {
  const yes = (k: string) => answers[k] === true;
  const no = (k: string) => answers[k] === false;
  switch (category) {
    case 'BATTERY':
      if (motorisation === 'ELECTRIC' || yes('is_electric')) return ['DIAGNOSTIC', 'TOWING'];
      return no('dashboard_lights') && no('engine_cranks') ? ['BATTERY_START', 'BATTERY_REPLACE'] : ['BATTERY_START', 'DIAGNOSTIC'];
    case 'FLAT_TIRE':
      return yes('has_spare') && answers['tires_count'] !== '2 ou plus' ? ['TIRE_CHANGE', 'TIRE_ASSISTANCE'] : ['TIRE_ASSISTANCE', 'TOWING'];
    case 'ENGINE':
      return yes('can_drive') ? ['DIAGNOSTIC', 'TOWING'] : ['TOWING', 'DIAGNOSTIC'];
    case 'NO_START':
      if (no('fuel_level_ok')) return ['FUEL_DELIVERY', 'DIAGNOSTIC'];
      return no('engine_cranks') ? ['BATTERY_START', 'DIAGNOSTIC', 'TOWING'] : ['DIAGNOSTIC', 'TOWING'];
    case 'ACCIDENT':
      return ['TOWING'];
    case 'OUT_OF_FUEL':
      return ['FUEL_DELIVERY'];
    case 'WRONG_FUEL':
      return yes('engine_started') ? ['TOWING', 'DIAGNOSTIC'] : ['FUEL_DELIVERY', 'TOWING'];
    case 'KEYS_LOCKED':
      return ['LOCKOUT'];
    default:
      return ['DIAGNOSTIC', 'TOWING'];
  }
}
