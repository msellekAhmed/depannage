'use client';
import { useSyncExternalStore } from 'react';
import { AR } from './i18n-ar';
import { EN } from './i18n-en';

/** Pays où le site est en arabe (écrit de droite à gauche). */
export const ARABIC = new Set(['MA', 'DZ', 'TN']);
/** Pays où le site reste en français (langue officielle ou deuxième langue courante). Ailleurs : anglais. */
export const FRENCH_SPEAKING = new Set([
  'FR', 'BE', 'LU', 'MC', 'CH', 'MA', 'DZ', 'TN', 'CA', 'SN', 'CI', 'CM', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GA', 'CG', 'CD', 'GN', 'MG', 'MR', 'HT', 'RE', 'GP', 'MQ', 'GF', 'YT', 'NC', 'PF',
]);
export type Lang = 'fr' | 'en' | 'ar';
export const langForCountry = (country: string): Lang => {
  const c = country.toUpperCase();
  if (ARABIC.has(c)) return 'ar';
  return FRENCH_SPEAKING.has(c) ? 'fr' : 'en';
};
const dict = (l: Lang): Record<string, string> | null => (l === 'en' ? EN : l === 'ar' ? AR : null);

let current: Lang = 'fr';
const listeners = new Set<() => void>();

export const getLang = () => current;

/** Change la langue de toute l'interface (les écrans ouverts se redessinent, sans perdre la saisie). */
export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    // Arabe : tout le site s'affiche de droite à gauche
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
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
  let s = dict(current)?.[fr] ?? fr;
  if (args) for (const [k, v] of Object.entries(args)) s = s.split(`{${k}}`).join(v == null ? '' : String(v));
  return s;
}

/** Texte venant du serveur (pannes, prestations, pays, messages d'erreur) : traduit s'il est connu. */
export function tServer(fr: unknown): string {
  const s = fr == null ? '' : String(fr);
  const d = dict(current);
  if (!d) return s;
  if (d[s]) return d[s];
  const m = /^(.+) introuvable$/.exec(s);
  if (!m) return s;
  return current === 'ar' ? `${d[m[1]] ?? m[1]} غير موجود` : `${d[m[1]] ?? m[1]} not found`;
}

/** Table de libellés français traduite à la lecture : LABELS[code] renvoie le texte dans la langue courante. */
export function trMap<T extends Record<string, string>>(labels: T): T {
  return new Proxy(labels, { get: (o, k) => (typeof k === 'string' && typeof o[k] === 'string' ? t(o[k] as string) : Reflect.get(o, k)) });
}
