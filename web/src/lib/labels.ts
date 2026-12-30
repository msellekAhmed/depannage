import { t, trMap } from '@/lib/i18n';

/** Libellés en français, traduits à la lecture dans la langue de l'interface (voir trMap). */
type Tone = 'gray' | 'blue' | 'amber' | 'green' | 'red';
const withLabels = <T extends Record<string, { label: string; tone: Tone }>>(m: T): T =>
  new Proxy(m, { get: (o, k) => { const v = Reflect.get(o, k) as { label: string; tone: Tone } | undefined; return v && typeof v === 'object' && 'label' in v ? { ...v, label: t(v.label) } : v; } });

export const STATUS: Record<string, { label: string; tone: Tone }> = withLabels({
  DRAFT: { label: 'Brouillon', tone: 'gray' },
  PENDING: { label: 'Enregistrée', tone: 'gray' },
  SEARCHING: { label: 'Recherche d’un dépanneur', tone: 'blue' },
  OFFERED: { label: 'Recherche d’un dépanneur', tone: 'blue' },
  ACCEPTED: { label: 'Mission acceptée', tone: 'blue' },
  EN_ROUTE: { label: 'Dépanneur en route', tone: 'blue' },
  ARRIVED: { label: 'Dépanneur arrivé', tone: 'blue' },
  DIAGNOSIS: { label: 'Diagnostic', tone: 'blue' },
  AWAITING_APPROVAL: { label: 'Devis à valider', tone: 'amber' },
  APPROVED: { label: 'Devis accepté', tone: 'blue' },
  IN_PROGRESS: { label: 'Intervention en cours', tone: 'blue' },
  COMPLETED: { label: 'Terminée', tone: 'green' },
  CANCELLED: { label: 'Annulée', tone: 'gray' },
  FAILED: { label: 'Intervention impossible', tone: 'red' },
  DISPUTED: { label: 'Litige', tone: 'red' },
});

export const CATEGORY_ICONS: Record<string, string> = {
  BATTERY: '🔋', FLAT_TIRE: '🛞', ENGINE: '⚙️', NO_START: '🔑', ACCIDENT: '💥', OUT_OF_FUEL: '⛽', WRONG_FUEL: '🧪', KEYS_LOCKED: '🔒', OTHER: '❓',
};

export const VEHICLE_TYPES: Record<string, string> = trMap({ CITY_CAR: 'Citadine', SEDAN: 'Berline', SUV: 'SUV', UTILITY: 'Utilitaire', MOTORCYCLE: 'Moto', ELECTRIC: 'Véhicule électrique', OTHER: 'Autre' });
export const MOTORISATIONS: Record<string, string> = trMap({ PETROL: 'Essence', DIESEL: 'Diesel', ELECTRIC: 'Électrique', HYBRID: 'Hybride', LPG: 'GPL', OTHER: 'Autre' });
export const GEARBOX: Record<string, string> = trMap({ MANUAL: 'Manuelle', AUTOMATIC: 'Automatique' });
export const LOCATION_TYPES: Record<string, string> = trMap({
  PUBLIC_ROAD: 'Voie publique', OUTDOOR_PARKING: 'Parking extérieur', UNDERGROUND_PARKING: 'Parking souterrain', HOME: 'Domicile', HIGHWAY: 'Route ou voie rapide', OTHER: 'Autre emplacement',
});
export const DOC_TYPES: Record<string, string> = trMap({
  KBIS: 'Extrait Kbis / avis SIRENE', ID_CARD: 'Pièce d’identité', DRIVING_LICENSE: 'Permis de conduire', INSURANCE_RC_PRO: 'Assurance RC professionnelle',
  INSURANCE_VEHICLE: 'Assurance du véhicule', VEHICLE_REGISTRATION: 'Certificat d’immatriculation', HIGHWAY_APPROVAL: 'Agrément autoroute', PROFESSIONAL_CERTIFICATE: 'Attestation de capacité professionnelle', RIB: 'RIB', OTHER: 'Autre',
});
export const EQUIPMENT: Record<string, string> = trMap({
  JUMP_STARTER: 'Booster de démarrage', BATTERY_STOCK: 'Batteries de remplacement', TIRE_KIT: 'Kit pneumatique', JACK: 'Cric', FLATBED: 'Plateau', WHEEL_LIFT: 'Lève-roues', TOW_BAR: 'Barre de remorquage',
  FUEL_CAN: 'Jerrican carburant', FUEL_DRAIN_PUMP: 'Pompe de vidange', LOCKOUT_KIT: 'Kit d’ouverture', DIAGNOSTIC_TOOL: 'Valise de diagnostic', EV_MOBILE_CHARGER: 'Chargeur VE mobile',
});
export const PROVIDER_VEHICLES: Record<string, string> = trMap({ FLATBED_TRUCK: 'Camion plateau', TOW_TRUCK: 'Dépanneuse', SERVICE_VAN: 'Fourgon d’assistance', CAR: 'Voiture', MOTORCYCLE: 'Moto' });
export const VERIFICATION: Record<string, string> = trMap({
  BROUILLON: 'Brouillon', SOUMIS: 'Soumis', EN_VERIFICATION: 'En vérification', COMPLEMENT_REQUIRED: 'Complément requis', APPROUVE: 'Approuvé', REFUSE: 'Refusé', SUSPENDU: 'Suspendu', EXPIRE: 'Expiré',
});
export const INCIDENTS: Record<string, string> = trMap({
  CUSTOMER_ABSENT: 'Client absent', VEHICLE_NOT_FOUND: 'Véhicule introuvable', ACCESS_IMPOSSIBLE: 'Accès impossible', DIFFERENT_BREAKDOWN: 'Panne différente',
  INTERVENTION_IMPOSSIBLE: 'Intervention impossible', DANGEROUS_SITUATION: 'Situation dangereuse',
});
export const TICKET_STATUS: Record<string, string> = trMap({ NOUVEAU: 'Nouveau', EN_COURS: 'En cours', EN_ATTENTE: 'En attente', RESOLU: 'Résolu', CLOS: 'Clos' });
export const BLOCKERS: Record<string, string> = trMap({
  NO_ACTIVE_VEHICLE: 'Aucun véhicule d’intervention actif', NO_SERVICES: 'Aucune prestation déclarée', NOT_AUTHORIZED_BY_COMPANY: 'Non autorisé par votre entreprise',
  COMPANY_NOT_APPROVED: 'Entreprise non validée', MEMBERSHIP_INACTIVE: 'Rattachement inactif',
});
export const blockerLabel = (b: string) =>
  BLOCKERS[b] ?? (b.startsWith('MISSING_DOC_') ? t('Document manquant ou expiré : {v}', { v: DOC_TYPES[b.slice(12)] ?? b.slice(12) }) : b.startsWith('PROFILE_') ? t('Dossier {v}', { v: VERIFICATION[b.slice(8)]?.toLowerCase() ?? b.slice(8) }) : b);

/** Statuts des justificatifs. */
export const MONEY_STATUS: Record<string, { label: string; tone: Tone }> = withLabels({
  PENDING: { label: 'En attente', tone: 'amber' },
  VALID: { label: 'Validé', tone: 'green' },
  REJECTED: { label: 'Refusé', tone: 'red' },
  EXPIRED: { label: 'Expiré', tone: 'red' },
});

/** Libellés des événements d'historique sans changement de statut. */
export const EVENT_LABELS: Record<string, string> = trMap({
  'quote.firm_lower': 'Prix revu à la baisse par le dépanneur',
  'quote.proposed': 'Nouveau devis proposé',
  'quote.approved': 'Devis accepté',
  'quote.rejected': 'Devis refusé',
  'customer.confirmed_completion': 'Fin d’intervention confirmée par le client',
  'incident.reported': 'Problème signalé par le dépanneur',
  'price.announced': 'Prix annoncé par le dépanneur',
  'selection.chosen': 'Dépanneur choisi sur la carte',
  'selection.released': 'Dépanneur choisi indisponible — nouveau choix demandé',
  'selection.auto': 'Attribution automatique demandée',
  'search.radius_expanded': 'Élargissement de la zone de recherche',
});
export const eventLabel = (type: string, toStatus?: string) =>
  toStatus ? STATUS[toStatus]?.label ?? toStatus : EVENT_LABELS[type] ?? (type.startsWith('incident.') ? t('Signalement : {v}', { v: INCIDENTS[type.slice(9).toUpperCase()] ?? type.slice(9) }) : t('Mise à jour'));
