import 'package:flutter/material.dart';

import 'i18n.dart';

class StatusInfo {
  final String label;
  final Color color;
  const StatusInfo(this.label, this.color);
}

const _blue = Color(0xFF1F6F6A), _amber = Color(0xFFE8431F), _green = Color(0xFF059669), _red = Color(0xFFDC2626), _gray = Color(0xFF64748B);

const statusInfoFr = <String, StatusInfo>{
  'PENDING': StatusInfo('Enregistrée', _gray),
  'SEARCHING': StatusInfo('Recherche d’un dépanneur', _blue),
  'OFFERED': StatusInfo('Recherche d’un dépanneur', _blue),
  'ACCEPTED': StatusInfo('Mission acceptée', _blue),
  'EN_ROUTE': StatusInfo('Dépanneur en route', _blue),
  'ARRIVED': StatusInfo('Dépanneur arrivé', _blue),
  'DIAGNOSIS': StatusInfo('Diagnostic', _blue),
  'AWAITING_APPROVAL': StatusInfo('Devis à valider', _amber),
  'APPROVED': StatusInfo('Devis accepté', _blue),
  'IN_PROGRESS': StatusInfo('Intervention en cours', _blue),
  'COMPLETED': StatusInfo('Terminée', _green),
  'CANCELLED': StatusInfo('Annulée', _gray),
  'FAILED': StatusInfo('Intervention impossible', _red),
  'DISPUTED': StatusInfo('Litige', _red),
};

const categoryIcons = {'BATTERY': '🔋', 'FLAT_TIRE': '🛞', 'ENGINE': '⚙️', 'NO_START': '🔑', 'ACCIDENT': '💥', 'OUT_OF_FUEL': '⛽', 'WRONG_FUEL': '🧪', 'KEYS_LOCKED': '🔒', 'OTHER': '❓'};
const vehicleTypesFr = {'CITY_CAR': 'Citadine', 'SEDAN': 'Berline', 'SUV': 'SUV', 'UTILITY': 'Utilitaire', 'MOTORCYCLE': 'Moto', 'ELECTRIC': 'Véhicule électrique', 'OTHER': 'Autre'};
const motorisationsFr = {'PETROL': 'Essence', 'DIESEL': 'Diesel', 'ELECTRIC': 'Électrique', 'HYBRID': 'Hybride', 'LPG': 'GPL', 'OTHER': 'Autre'};
const locationTypesFr = {
  'PUBLIC_ROAD': 'Voie publique', 'OUTDOOR_PARKING': 'Parking extérieur', 'UNDERGROUND_PARKING': 'Parking souterrain', 'HOME': 'Domicile', 'HIGHWAY': 'Route ou voie rapide', 'OTHER': 'Autre emplacement',
};
const incidentsFr = {
  'CUSTOMER_ABSENT': 'Client absent', 'VEHICLE_NOT_FOUND': 'Véhicule introuvable', 'ACCESS_IMPOSSIBLE': 'Accès impossible', 'DIFFERENT_BREAKDOWN': 'Panne différente',
  'INTERVENTION_IMPOSSIBLE': 'Intervention impossible', 'DANGEROUS_SITUATION': 'Situation dangereuse',
};
const verificationFr = {
  'BROUILLON': 'Brouillon', 'SOUMIS': 'Soumis', 'EN_VERIFICATION': 'En vérification', 'COMPLEMENT_REQUIRED': 'Complément requis', 'APPROUVE': 'Approuvé', 'REFUSE': 'Refusé', 'SUSPENDU': 'Suspendu', 'EXPIRE': 'Expiré',
};
const blockersFr = {
  'NO_ACTIVE_VEHICLE': 'Aucun véhicule d’intervention actif', 'NO_SERVICES': 'Aucune prestation déclarée', 'NOT_AUTHORIZED_BY_COMPANY': 'Non autorisé par votre entreprise',
  'COMPANY_NOT_APPROVED': 'Entreprise non validée', 'MEMBERSHIP_INACTIVE': 'Rattachement inactif',
};
/// Libellés traduits dans la langue de l'interface (lus à chaque affichage).
Map<String, StatusInfo> get statusInfo => statusInfoFr.map((k, v) => MapEntry(k, StatusInfo(tr(v.label), v.color)));
Map<String, String> _tr(Map<String, String> m) => m.map((k, v) => MapEntry(k, tr(v)));
Map<String, String> get vehicleTypes => _tr(vehicleTypesFr);
Map<String, String> get motorisations => _tr(motorisationsFr);
Map<String, String> get locationTypes => _tr(locationTypesFr);
Map<String, String> get incidents => _tr(incidentsFr);
Map<String, String> get verification => _tr(verificationFr);
Map<String, String> get blockers => _tr(blockersFr);
Map<String, String> get docTypes => _tr(docTypesFr);

String blockerLabel(String b) => blockers[b] ?? (b.startsWith('MISSING_DOC_') ? tr('Document manquant : {v}', {'v': b.substring(12)}) : b.startsWith('PROFILE_') ? tr('Dossier {v}', {'v': verification[b.substring(8)] ?? b}) : b);

const docTypesFr = {
  'KBIS': 'Extrait Kbis / avis SIRENE',
  'ID_CARD': 'Pièce d’identité',
  'DRIVING_LICENSE': 'Permis de conduire',
  'INSURANCE_RC_PRO': 'Assurance RC professionnelle',
  'INSURANCE_VEHICLE': 'Assurance du véhicule',
  'VEHICLE_REGISTRATION': 'Certificat d’immatriculation',
  'HIGHWAY_APPROVAL': 'Agrément autoroute',
  'PROFESSIONAL_CERTIFICATE': 'Attestation de capacité professionnelle',
  'OTHER': 'Autre',
};

/// Véhicules d'intervention des professionnels.
const providerVehiclesFr = {'FLATBED_TRUCK': 'Camion plateau', 'TOW_TRUCK': 'Dépanneuse', 'SERVICE_VAN': 'Fourgon d’assistance', 'CAR': 'Voiture', 'MOTORCYCLE': 'Moto'};
const equipmentFr = {
  'JUMP_STARTER': 'Booster de démarrage', 'BATTERY_STOCK': 'Batteries de remplacement', 'TIRE_KIT': 'Kit pneumatique', 'JACK': 'Cric', 'FLATBED': 'Plateau', 'WHEEL_LIFT': 'Lève-roues', 'TOW_BAR': 'Barre de remorquage',
  'FUEL_CAN': 'Jerrican carburant', 'FUEL_DRAIN_PUMP': 'Pompe de vidange', 'LOCKOUT_KIT': 'Kit d’ouverture', 'DIAGNOSTIC_TOOL': 'Valise de diagnostic', 'EV_MOBILE_CHARGER': 'Chargeur VE mobile',
};
/// Statut d'un justificatif.
const docStatusFr = <String, StatusInfo>{'PENDING': StatusInfo('En attente', _amber), 'VALID': StatusInfo('Validé', _green), 'REJECTED': StatusInfo('Refusé', _red), 'EXPIRED': StatusInfo('Expiré', _red)};
const memberRolesFr = {'OWNER': 'Responsable', 'MANAGER': 'Gestionnaire', 'TECHNICIAN': 'Dépanneur'};
const availabilityFr = <String, StatusInfo>{'EN_LIGNE': StatusInfo('En ligne', _green), 'OCCUPE': StatusInfo('Occupé', _amber), 'HORS_LIGNE': StatusInfo('Hors ligne', _gray)};
Map<String, String> get providerVehicles => _tr(providerVehiclesFr);
Map<String, String> get equipment => _tr(equipmentFr);
Map<String, String> get memberRoles => _tr(memberRolesFr);
StatusInfo docStatus(String s) => docStatusFr[s] == null ? StatusInfo(s, _gray) : StatusInfo(tr(docStatusFr[s]!.label), docStatusFr[s]!.color);
StatusInfo availabilityInfo(String s) => availabilityFr[s] == null ? StatusInfo(s, _gray) : StatusInfo(tr(availabilityFr[s]!.label), availabilityFr[s]!.color);
/// Couleur d'un statut de dossier (approuvé en vert, refusé ou suspendu en rouge, sinon orange).
Color verificationColor(String s) => s == 'APPROUVE' ? _green : ['REFUSE', 'SUSPENDU', 'EXPIRE'].contains(s) ? _red : _amber;
