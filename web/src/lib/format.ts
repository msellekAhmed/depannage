import { getLang } from './i18n';

/** Format des nombres et des dates selon la langue de l'interface (arabe : chiffres latins, comme au Maghreb). */
const locale = () => (getLang() === 'en' ? 'en-GB' : 'fr-FR');

/** Montant (en centimes / unités mineures) dans la devise indiquée, euro par défaut. */
export const eur = (cents: number | null | undefined, currency = 'EUR') => {
  if (cents == null) return '—';
  const digits = cents % 100 === 0 ? 0 : 2;
  // Dirham marocain : « 380 DH », comme au Maroc, quelle que soit la langue
  if (currency === 'MAD') return `${new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(cents / 100)}\u00a0DH`;
  return new Intl.NumberFormat(locale(), { style: 'currency', currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(cents / 100);
};
export const money = eur;
export const dateTime = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const date = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString(locale()) : '—');
export const time = (d: string | Date) => new Date(d).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
export const minutes = (s: number | null | undefined) => {
  if (s == null) return '—';
  const m = Math.max(1, Math.round(s / 60));
  if (getLang() === 'ar') return m < 60 ? `${m} د` : `${Math.floor(m / 60)} س ${String(m % 60).padStart(2, '0')} د`;
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
export const km = (m: number | null | undefined) => {
  if (m == null) return '—';
  const v = (m / 1000).toFixed(1);
  return `${getLang() === 'en' ? v : v.replace('.', ',')} ${getLang() === 'ar' ? 'كم' : 'km'}`;
};
