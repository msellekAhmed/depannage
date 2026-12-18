'use client';
import { useEffect, useState } from 'react';
import { API_URL } from './api';

export interface Country { code: string; name: string; phonePrefix: string; currency: string; businessIdLabel: string }

const KEY = 'dep.country';
const EVENT = 'dep-country';

/** Centre de carte par défaut (capitale ou grande ville) et exemple de numéro mobile, par pays. */
export const COUNTRY_HINTS: Record<string, { center: [number, number]; phone: string }> = {
  FR: { center: [48.8566, 2.3522], phone: '06 12 34 56 78' }, BE: { center: [50.8503, 4.3517], phone: '0470 12 34 56' },
  LU: { center: [49.6116, 6.1319], phone: '621 123 456' }, CH: { center: [46.948, 7.4474], phone: '079 123 45 67' },
  MC: { center: [43.7384, 7.4246], phone: '06 12 34 56 78' }, DE: { center: [52.52, 13.405], phone: '0151 23456789' },
  NL: { center: [52.3676, 4.9041], phone: '06 12345678' }, AT: { center: [48.2082, 16.3738], phone: '0664 1234567' },
  ES: { center: [40.4168, -3.7038], phone: '612 34 56 78' }, PT: { center: [38.7223, -9.1393], phone: '912 345 678' },
  IT: { center: [41.9028, 12.4964], phone: '312 345 6789' }, IE: { center: [53.3498, -6.2603], phone: '085 123 4567' },
  GB: { center: [51.5074, -0.1278], phone: '07400 123456' }, PL: { center: [52.2297, 21.0122], phone: '512 345 678' },
  MA: { center: [33.5731, -7.5898], phone: '06 12 34 56 78' }, DZ: { center: [36.7538, 3.0588], phone: '0550 12 34 56' },
  TN: { center: [36.8065, 10.1815], phone: '20 123 456' },
};

/** Numéros d'urgence (112 dans toute l'Europe). */
export const EMERGENCY: Record<string, string> = { MA: '15 (protection civile) ou 19 (police)', DZ: '14 (protection civile) ou 17 (police)', TN: '198 (protection civile) ou 197 (police)' };
export const emergencyNumber = (code: string) => EMERGENCY[code] ?? '112';

/** Drapeau emoji à partir du code ISO. */
export const flag = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));

const TZ: Record<string, string> = {
  'Europe/Paris': 'FR', 'Europe/Brussels': 'BE', 'Europe/Luxembourg': 'LU', 'Europe/Zurich': 'CH', 'Europe/Monaco': 'MC', 'Europe/Berlin': 'DE',
  'Europe/Amsterdam': 'NL', 'Europe/Vienna': 'AT', 'Europe/Madrid': 'ES', 'Europe/Lisbon': 'PT', 'Europe/Rome': 'IT', 'Europe/Dublin': 'IE',
  'Europe/London': 'GB', 'Europe/Warsaw': 'PL', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ', 'Africa/Tunis': 'TN',
};

/** Pays deviné au premier lancement : fuseau horaire, puis langue du navigateur, sinon France. */
function guess(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (TZ[tz]) return TZ[tz];
    const region = navigator.language.split('-')[1]?.toUpperCase();
    if (region && COUNTRY_HINTS[region]) return region;
  } catch {
    /* ignore */
  }
  return 'FR';
}

export function getCountry(): string {
  if (typeof window === 'undefined') return 'FR';
  let c = localStorage.getItem(KEY);
  if (!c) {
    c = guess();
    localStorage.setItem(KEY, c);
  }
  return c;
}

export function setCountry(code: string) {
  localStorage.setItem(KEY, code);
  window.dispatchEvent(new Event(EVENT));
}

let countriesCache: Promise<Country[]> | null = null;
export function loadCountries(): Promise<Country[]> {
  countriesCache ??= fetch(`${API_URL}/geo/countries`).then((r) => (r.ok ? r.json() : [])).catch(() => {
    countriesCache = null;
    return [];
  });
  return countriesCache;
}

/** Pays choisi (synchronisé entre onglets et composants) et liste des pays desservis. */
export function useCountry() {
  const [code, setCode] = useState('FR');
  const [countries, setCountries] = useState<Country[]>([]);
  useEffect(() => {
    const sync = () => setCode(getCountry());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    void loadCountries().then(setCountries);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const country = countries.find((c) => c.code === code) ?? null;
  return { code, country, countries, setCountry, hint: COUNTRY_HINTS[code] ?? COUNTRY_HINTS.FR };
}
