'use client';
import { useSyncExternalStore } from 'react';
import { EN } from './i18n-en';

/** Pays où le site reste en français (langue officielle ou deuxième langue courante). Ailleurs : anglais. */
export const FRENCH_SPEAKING = new Set([
  'FR', 'BE', 'LU', 'MC', 'CH', 'MA', 'DZ', 'TN', 'CA', 'SN', 'CI', 'CM', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GA', 'CG', 'CD', 'GN', 'MG', 'MR', 'HT', 'RE', 'GP', 'MQ', 'GF', 'YT', 'NC', 'PF',
]);
export type Lang = 'fr' | 'en';
export const langForCountry = (country: string): Lang => (FRENCH_SPEAKING.has(country.toUpperCase()) ? 'fr' : 'en');

let current: Lang = 'fr';
const listeners = new Set<() => void>();

export const getLang = () => current;

/** Change la langue de toute l'interface (les écrans ouverts se redessinent, sans perdre la saisie). */
export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((l) => l());
}

/** À appeler dans chaque composant affichant du texte : le redessine quand la langue change. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => 'fr',
  );
}

/** Texte de l'interface : le français sert de clé ; valeurs variables écrites {nom}. */
export function t(fr: string, args?: Record<string, unknown>): string {
  let s = current === 'en' ? EN[fr] ?? fr : fr;
  if (args) for (const [k, v] of Object.entries(args)) s = s.split(`{${k}}`).join(v == null ? '' : String(v));
  return s;
}

/** Texte venant du serveur (pannes, prestations, pays, messages d'erreur) : traduit s'il est connu. */
export function tServer(fr: unknown): string {
  const s = fr == null ? '' : String(fr);
  if (current !== 'en') return s;
  if (EN[s]) return EN[s];
  const m = /^(.+) introuvable$/.exec(s);
  return m ? `${EN[m[1]] ?? m[1]} not found` : s;
}

/** Table de libellés français traduite à la lecture : LABELS[code] renvoie le texte dans la langue courante. */
export function trMap<T extends Record<string, string>>(labels: T): T {
  return new Proxy(labels, { get: (o, k) => (typeof k === 'string' && typeof o[k] === 'string' ? t(o[k] as string) : Reflect.get(o, k)) });
}
