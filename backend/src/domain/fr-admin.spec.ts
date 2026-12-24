import { extentRadiusKm, fromAdminArea, fromPhoton, GeocodingService } from '../modules/geo/geocoding.service';
import { DEPARTMENTS, REGIONS } from './fr-admin-data';
import { normalizeName, searchAdminAreas } from './fr-admin';

describe('Régions et départements (recherche d’adresse)', () => {
  it('référentiel complet : 18 régions, 101 départements, coordonnées plausibles', () => {
    expect(REGIONS).toHaveLength(18);
    expect(DEPARTMENTS).toHaveLength(101);
    expect(new Set(DEPARTMENTS.map((d) => d[0])).size).toBe(101);
    const regionNames = new Set(REGIONS.map((r) => r[1]));
    for (const [, , region, lat, lng, r] of DEPARTMENTS) {
      expect(regionNames.has(region)).toBe(true);
      expect(Math.abs(lat)).toBeLessThan(52);
      expect(Math.abs(lng)).toBeLessThan(62);
      expect(r).toBeGreaterThan(5);
      expect(r).toBeLessThan(300);
    }
  });

  it('normalise accents, tirets, apostrophes et « St »', () => {
    expect(normalizeName('Île-de-France')).toBe('ile de france');
    expect(normalizeName("Val-d'Oise")).toBe('val d oise');
    expect(normalizeName('St-Denis')).toBe('saint denis');
  });

  it.each([
    ['ile de france', 'Île-de-France', 'region'],
    ['Île-de-France', 'Île-de-France', 'region'],
    ['ILE-DE-FR', 'Île-de-France', 'region'],
    ['region bretagne', 'Bretagne', 'region'],
    ['paca', "Provence-Alpes-Côte d'Azur", 'region'],
    ['IDF', 'Île-de-France', 'region'],
    ['provence alpes', "Provence-Alpes-Côte d'Azur", 'region'],
    ['val d oise', "Val-d'Oise", 'department'],
    ["val-d'oise", "Val-d'Oise", 'department'],
    ['seine saint denis', 'Seine-Saint-Denis', 'department'],
    ['seine st denis', 'Seine-Saint-Denis', 'department'],
    ['alpes mar', 'Alpes-Maritimes', 'department'],
    ['bouches du rhone', 'Bouches-du-Rhône', 'department'],
    ['75', 'Paris', 'department'],
    ['2a', 'Corse-du-Sud', 'department'],
    ['974', 'La Réunion', 'region'],
    ['departement 93', undefined, undefined],
  ])('« %s » → %s', (q, name, kind) => {
    const r = searchAdminAreas(q);
    if (!name) {
      if (q === 'departement 93') expect(r[0]?.name).toBe('Seine-Saint-Denis');
      else expect(r).toEqual([]);
      return;
    }
    expect(r[0]?.name).toBe(name);
    if (q !== '974') expect(r[0]?.kind).toBe(kind);
  });

  it('région avant département homonyme (Guadeloupe, Corse…)', () => {
    expect(searchAdminAreas('guadeloupe').map((a) => a.kind)).toEqual(['region', 'department']);
    expect(searchAdminAreas('corse').map((a) => a.name)).toEqual(['Corse', 'Corse-du-Sud', 'Haute-Corse']);
  });

  it('ne propose rien pour une saisie trop courte, des mots vides ou une rue', () => {
    expect(searchAdminAreas('de')).toEqual([]);
    expect(searchAdminAreas('de la')).toEqual([]);
    expect(searchAdminAreas('12 rue de rivoli')).toEqual([]);
    expect(searchAdminAreas('99')).toEqual([]);
  });

  it('Île-de-France : centre et rayon couvrant Paris et la grande couronne', () => {
    const idf = searchAdminAreas('ile de france')[0];
    expect(idf.lat).toBeCloseTo(48.7, 0);
    expect(idf.lng).toBeCloseTo(2.5, 0);
    expect(idf.radiusKm).toBeGreaterThan(60);
    expect(idf.radiusKm).toBeLessThan(120);
  });

  it('libellés : région et département', () => {
    const [r] = searchAdminAreas('ile de france');
    expect(fromAdminArea(r)).toMatchObject({ label: 'Île-de-France, France', main: 'Île-de-France', secondary: 'Région, France', kind: 'region', countryCode: 'FR', radiusKm: r.radiusKm });
    const [d] = searchAdminAreas('95');
    expect(fromAdminArea(d)).toMatchObject({ label: "Val-d'Oise (95), Île-de-France, France", main: "Val-d'Oise (95)", secondary: 'Département · Île-de-France, France', kind: 'department' });
  });

  it('OpenStreetMap : provinces, wilayas et comtés reconnus avec un rayon', () => {
    const a = fromPhoton({ geometry: { coordinates: [-7.6, 33.5] }, properties: { name: 'Casablanca-Settat', type: 'state', country: 'Maroc', countrycode: 'ma', extent: [-8.9, 33.9, -6.6, 32.0] } });
    expect(a).toMatchObject({ kind: 'region', main: 'Casablanca-Settat', countryCode: 'MA', label: 'Casablanca-Settat, Maroc' });
    expect(a.radiusKm).toBeGreaterThan(100);
    const c = fromPhoton({ geometry: { coordinates: [4.35, 50.85] }, properties: { name: 'Brabant flamand', type: 'county', state: 'Flandre', country: 'Belgique', countrycode: 'be' } });
    expect(c).toMatchObject({ kind: 'department', secondary: 'Département · Flandre, Belgique', radiusKm: undefined });
    expect(extentRadiusKm(undefined, 0, 0)).toBeUndefined();
  });

  it('recherche : régions en tête, et proposées même si le service d’adresses externe est indisponible', async () => {
    const store = new Map<string, unknown>();
    const redis = { getJson: async (k: string) => store.get(k) ?? null, setJson: async (k: string, v: unknown) => void store.set(k, v) };
    const svc = new GeocodingService({} as never, redis as never);
    const realFetch = global.fetch;
    global.fetch = (async () => { throw new Error('réseau coupé'); }) as typeof fetch;
    try {
      const r = await svc.search('ile de france', { country: 'FR' });
      expect(r[0]).toMatchObject({ main: 'Île-de-France', kind: 'region' });
      expect(store.size).toBe(0); // pas de mise en cache d'un résultat partiel
      expect(await svc.search('ile de france', { country: 'MA' })).toEqual([]);
    } finally {
      global.fetch = realFetch;
    }
  });
});
