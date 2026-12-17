/** Arithmétique monétaire en centimes entiers (REG-026). */
export const bps = (amountCents: number, rateBps: number) => Math.round((amountCents * rateBps) / 10_000);
export const vatOf = (htCents: number, vatRateBps: number) => bps(htCents, vatRateBps);
export const formatEur = (cents: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
