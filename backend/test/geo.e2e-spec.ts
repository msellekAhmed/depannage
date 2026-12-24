/** Recherche d'adresse : régions et départements français proposés (zones d'intervention, lieu approximatif). */
import { Ctx } from './helpers';

jest.setTimeout(60_000);

describe('Recherche d’adresse : régions et départements', () => {
  const ctx = new Ctx();
  beforeAll(() => ctx.init());
  afterAll(() => ctx.close());

  it.each([
    ['ile de france', 'Île-de-France', 'region'],
    ['Île-de-France', 'Île-de-France', 'region'],
    ['idf', 'Île-de-France', 'region'],
    ["val d'oise", "Val-d'Oise (95)", 'department'],
    ['93', 'Seine-Saint-Denis (93)', 'department'],
    ['bouches-du-rhone', 'Bouches-du-Rhône (13)', 'department'],
  ])('« %s » → %s en premier', async (q, main, kind) => {
    const res = await ctx.http.get('/geo/search').query({ q, country: 'FR' }).expect(200);
    expect(res.body[0]).toMatchObject({ main, kind, countryCode: 'FR' });
    expect(res.body[0].radiusKm).toBeGreaterThan(5);
    expect(typeof res.body[0].lat).toBe('number');
  });

  it('pays sélectionné dans l’application (en-tête) ; pas de région française hors France', async () => {
    const fr = await ctx.http.get('/geo/search').query({ q: 'bretagne' }).set('x-country', 'FR').expect(200);
    expect(fr.body[0]).toMatchObject({ main: 'Bretagne', kind: 'region' });
    const ma = await ctx.http.get('/geo/search').query({ q: 'bretagne', country: 'MA' }).expect(200);
    expect(ma.body.some((a: { kind?: string; countryCode?: string }) => a.countryCode === 'FR')).toBe(false);
  });
});
