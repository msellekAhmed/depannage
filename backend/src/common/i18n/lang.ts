/** Pays francophones : interface (et messages envoyés) en français ; arabe au Maghreb ; anglais ailleurs. Mêmes listes que l'application et le site. */
export const FRENCH_SPEAKING_COUNTRIES = new Set([
  'FR', 'BE', 'LU', 'MC', 'CH', 'MA', 'DZ', 'TN', 'CA', 'SN', 'CI', 'CM', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GA', 'CG', 'CD', 'GN', 'MG', 'MR', 'HT', 'RE', 'GP', 'MQ', 'GF', 'YT', 'NC', 'PF',
]);

/** Pays où l'interface est en arabe (Maroc, Algérie, Tunisie). */
export const ARABIC_COUNTRIES = new Set(['MA', 'DZ', 'TN']);

export type Lang = 'fr' | 'en' | 'ar';

export const langFor = (countryCode?: string | null): Lang => {
  const c = (countryCode ?? 'FR').toUpperCase();
  if (ARABIC_COUNTRIES.has(c)) return 'ar';
  return FRENCH_SPEAKING_COUNTRIES.has(c) ? 'fr' : 'en';
};
