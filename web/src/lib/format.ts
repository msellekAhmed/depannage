/** Montant (en centimes / unités mineures) dans la devise indiquée, euro par défaut. */
export const eur = (cents: number | null | undefined, currency = 'EUR') => {
  if (cents == null) return '—';
  const f = new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: cents % 100 === 0 ? 0 : 2, minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
  // Dirham marocain : « 380 DH », comme au Maroc
  return currency === 'MAD' ? f.replace(/MAD$/, 'DH') : f;
};
export const money = eur;
export const dateTime = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const date = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—');
export const minutes = (s: number | null | undefined) => {
  if (s == null) return '—';
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
export const km = (m: number | null | undefined) => (m == null ? '—' : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
