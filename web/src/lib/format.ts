export const eur = (cents: number | null | undefined) =>
  cents == null ? '—' : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
export const dateTime = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const date = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—');
export const minutes = (s: number | null | undefined) => (s == null ? '—' : `${Math.max(1, Math.round(s / 60))} min`);
export const km = (m: number | null | undefined) => (m == null ? '—' : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
