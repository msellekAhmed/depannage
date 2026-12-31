/** Pays francophones : interface (et messages envoyés) en français, anglais ailleurs. Même liste que l'application et le site. */
export const FRENCH_SPEAKING_COUNTRIES = new Set([
  'FR', 'BE', 'LU', 'MC', 'CH', 'MA', 'DZ', 'TN', 'CA', 'SN', 'CI', 'CM', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GA', 'CG', 'CD', 'GN', 'MG', 'MR', 'HT', 'RE', 'GP', 'MQ', 'GF', 'YT', 'NC', 'PF',
]);

export type Lang = 'fr' | 'en';

export const langFor = (countryCode?: string | null): Lang => (FRENCH_SPEAKING_COUNTRIES.has((countryCode ?? 'FR').toUpperCase()) ? 'fr' : 'en');
