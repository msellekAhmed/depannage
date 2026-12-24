import { AdminArea, DEPARTMENTS, REGIONS } from './fr-admin-data';

export type { AdminArea } from './fr-admin-data';

/** Minuscules, sans accents, tirets et apostrophes remplacés par des espaces. */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-'’.,]/g, ' ')
    .replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte')
    .replace(/\s+/g, ' ')
    .trim();
}

const AREAS: AdminArea[] = [
  ...REGIONS.map(([code, name, lat, lng, radiusKm]): AdminArea => ({ kind: 'region', code, name, lat, lng, radiusKm })),
  ...DEPARTMENTS.map(([code, name, region, lat, lng, radiusKm]): AdminArea => ({ kind: 'department', code, name, region, lat, lng, radiusKm })),
];
const INDEX = AREAS.map((a) => ({ a, n: normalizeName(a.name), words: normalizeName(a.name).split(' ') }));
/** Mots sans valeur discriminante (« de », « la »…) : ignorés quand ils sont tapés seuls. */
const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'en', 'sur']);
/** Abréviations d'usage courant. */
const ALIASES: Record<string, string> = {
  idf: 'Île-de-France', paca: "Provence-Alpes-Côte d'Azur", aura: 'Auvergne-Rhône-Alpes', bfc: 'Bourgogne-Franche-Comté',
  cvl: 'Centre-Val de Loire', hdf: 'Hauts-de-France', npdc: 'Nord', 'cote d azur': "Provence-Alpes-Côte d'Azur",
};
/** Préfixes facultatifs que l'utilisateur peut taper devant le nom. */
const PREFIX = /^(region|departement|dept|dep)\s+/;

/**
 * Régions et départements correspondant à la saisie :
 *  - code de département (« 75 », « 2A », « 974 ») ;
 *  - nom complet ou début de nom, sans accents ni tirets (« ile de france », « val d oise ») ;
 *  - abréviation courante (« idf », « paca ») ;
 *  - chaque mot tapé doit commencer un mot du nom (« alpes mar » → Alpes-Maritimes).
 * Résultats triés : correspondance exacte, puis début de nom, puis régions avant départements.
 */
export function searchAdminAreas(query: string, limit = 3): AdminArea[] {
  const q = normalizeName(query).replace(PREFIX, '');
  if (!q) return [];
  if (/^(\d{2,3}|2[ab])$/.test(q)) {
    const code = q.toUpperCase();
    const d = AREAS.find((a) => a.kind === 'department' && a.code === code);
    return d ? [d] : [];
  }
  const alias = ALIASES[q];
  if (alias) return AREAS.filter((a) => a.name === alias).slice(0, 1);
  const typed = q.split(' ');
  if (typed.every((w) => STOP.has(w)) || q.length < 3) return [];
  const scored: Array<{ a: AdminArea; score: number }> = [];
  for (const { a, n, words } of INDEX) {
    let score: number;
    if (n === q) score = 0;
    else if (n.startsWith(q)) score = 1;
    else if (typed.every((t) => STOP.has(t) || words.some((w) => w.startsWith(t)))) score = 2;
    else continue;
    scored.push({ a, score: score * 2 + (a.kind === 'region' ? 0 : 1) });
  }
  return scored.sort((x, y) => x.score - y.score || x.a.name.localeCompare(y.a.name, 'fr')).slice(0, limit).map((x) => x.a);
}
