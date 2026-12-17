import { RequestStatus } from '@prisma/client';

export const STATUS_LABELS: Record<RequestStatus, string> = {
  DRAFT: 'Brouillon',
  PENDING: 'Demande enregistrée',
  SEARCHING: 'Recherche d’un dépanneur en cours',
  OFFERED: 'Proposition envoyée à un dépanneur',
  ACCEPTED: 'Mission acceptée',
  EN_ROUTE: 'Le dépanneur est en route',
  ARRIVED: 'Le dépanneur est arrivé',
  DIAGNOSIS: 'Diagnostic en cours',
  AWAITING_APPROVAL: 'Nouveau devis en attente de votre accord',
  APPROVED: 'Nouveau devis accepté',
  IN_PROGRESS: 'Intervention en cours',
  COMPLETED: 'Intervention terminée',
  PAYMENT_PENDING: 'Paiement en attente',
  PAID: 'Paiement confirmé',
  CANCELLED: 'Demande annulée',
  FAILED: 'Intervention impossible',
  DISPUTED: 'Litige ouvert',
};

/** Statuts notifiés au client (REG-010 — « toute modification de statut »). OFFERED est interne. */
export const CUSTOMER_SILENT: RequestStatus[] = ['OFFERED', 'DRAFT'];
