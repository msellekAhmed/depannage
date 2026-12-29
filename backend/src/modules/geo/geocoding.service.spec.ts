import { GeocodingService } from './geocoding.service';
import { COUNTRY_BBOX, countryMatches } from '../../domain/country-bbox';

const feature = (name: string, countrycode: string, lng: number, lat: number, extra: Record<string, unknown> = {}) => ({
  geometry: { coordinates: [lng, lat] },
  properties: { name, countrycode, country: countrycode === 'MA' ? 'Maroc' : 'France', type: 'street', street: name, city: countrycode === 'MA' ? 'Casablanca' : 'Paris', ...extra },
});

describe('GeocodingService (hors France : Photon)', () => {
  const redis = { getJson: jest.fn().mockResolvedValue(null), setJson: jest.fn() };
  const svc = new GeocodingService({ googleMapsKey: undefined, mapboxToken: undefined } as never, redis as never);
  afterEach(() => jest.restoreAllMocks());

  const reply = (features: unknown[]) => new Response(JSON.stringify({ features }), { status: 200 });

  it('Maroc : recherche limitée à l’emprise du pays et résultats hors pays écartés', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(reply([
      feature('Boulevard Mohammed V', 'MA', -7.61, 33.59),
      feature('Boulevard Mohammed V', 'ES', -5.3, 35.89),
    ]));
    const out = await svc.search('boulevard mohammed v', { country: 'MA' });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain(`&bbox=${COUNTRY_BBOX.MA.join(',')}`);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ countryCode: 'MA', main: 'Boulevard Mohammed V', city: 'Casablanca' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('Maroc : les lieux codés EH dans OpenStreetMap (sud du pays) sont proposés', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(reply([feature('Avenue de la Mecque', 'EH', -13.2, 27.15, { city: 'Laâyoune' })]));
    const out = await svc.search('avenue laayoune', { country: 'MA' });
    expect(out.map((a) => a.city)).toEqual(['Laâyoune']);
  });

  it('rien dans l’emprise : recherche mondiale filtrée sur le pays', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce(reply([feature('Rue Rare', 'MA', -5, 34), feature('Rue Rare', 'FR', 2, 48)]));
    const out = await svc.search('rue rare', { country: 'MA' });
    expect(String(fetchMock.mock.calls[1][0])).not.toContain('bbox');
    expect(out.map((a) => a.countryCode)).toEqual(['MA']);
  });

  it('pays sans emprise connue (ex. Fidji) : recherche mondiale filtrée', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(reply([feature('Victoria Parade', 'FJ', 178.44, -18.14)]));
    const out = await svc.search('victoria parade', { country: 'FJ' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).not.toContain('bbox');
    expect(out).toHaveLength(1);
  });

  it('emprises valides pour tous les pays', () => {
    expect(Object.keys(COUNTRY_BBOX).length).toBeGreaterThan(160);
    for (const [code, [w, s, e, n]] of Object.entries(COUNTRY_BBOX)) {
      expect([code, w < e && s < n && w >= -180 && e <= 180 && s >= -90 && n <= 90]).toEqual([code, true]);
    }
    // Villes de référence dans l'emprise de leur pays
    const inside = (c: string, lng: number, lat: number) => { const [w, s, e, n] = COUNTRY_BBOX[c]; return lng >= w && lng <= e && lat >= s && lat <= n; };
    expect([inside('MA', -7.59, 33.57), inside('MA', -13.2, 27.15), inside('MA', -15.94, 23.68), inside('FR', 9.15, 41.39), inside('ES', -15.43, 28.12), inside('PT', -25.67, 37.74), inside('GB', -1.15, 60.15), inside('DZ', 3.06, 36.75), inside('TN', 10.18, 36.8)]).toEqual(Array(9).fill(true));
    expect(countryMatches('MA', 'EH')).toBe(true);
    expect(countryMatches('FR', 'EH')).toBe(false);
  });
});
