/**
 * Utilisation hors de France (Europe, Afrique du Nord) : pays choisi (en-tête X-Country), numéro national,
 * identifiant d'entreprise local, estimation et prix dans la devise du pays.
 */
import { auth, Ctx } from './helpers';

jest.setTimeout(120_000);

describe('International : un dépannage au Maroc, en dirhams', () => {
  const ctx = new Ctx();
  let admin: string;

  beforeAll(async () => {
    await ctx.init();
    admin = await ctx.login('admin@demo.local', true);
  });
  afterAll(() => ctx.close());

  const CASA = { lat: 33.5731, lng: -7.5898, address: '12 Boulevard Zerktouni, 20000 Casablanca, Maroc', city: 'Casablanca', postalCode: '20000', countryCode: 'MA', locationType: 'PUBLIC_ROAD', vehicleAccessible: true };

  it('liste des pays desservis', async () => {
    const list = (await ctx.http.get('/geo/countries').expect(200)).body as Array<{ code: string; currency: string; phonePrefix: string }>;
    expect(list.find((c) => c.code === 'MA')).toMatchObject({ currency: 'MAD', phonePrefix: '+212' });
    expect(list.map((c) => c.code)).toEqual(expect.arrayContaining(['FR', 'BE', 'ES', 'DZ', 'TN']));
  });

  it('dépanneur marocain : numéro national, ICE, validé, en ligne ; client : estimation et prix en MAD', async () => {
    const phone = '06' + String(Date.now()).slice(-8);
    const reg = await ctx.http.post('/providers/register').set('X-Country', 'MA').send({
      accountType: 'INDEPENDENT', siret: '001525375000088', legalStatus: 'Auto-entrepreneur', address: 'Casablanca',
      account: { firstName: 'Youssef', lastName: 'Amrani', phone, email: 'youssef@test.local', password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true },
    }).expect(201);
    const token = (await ctx.http.post('/auth/verify-phone').set('X-Country', 'MA').send({ phone, code: reg.body.devCode }).expect(200)).body.accessToken;
    const user = await ctx.prisma.user.findFirstOrThrow({ where: { email: 'youssef@test.local' } });
    expect(user).toMatchObject({ phone: `+212${phone.slice(1)}`, countryCode: 'MA' });
    const services = (await ctx.http.get('/catalog/services').expect(200)).body as Array<{ id: string; code: string }>;
    await ctx.http.put('/providers/services').set(auth(token)).send({ serviceIds: [services.find((s) => s.code === 'BATTERY_START')!.id] }).expect(200);
    await ctx.http.post('/providers/areas').set(auth(token)).send({ name: 'Casablanca', centerLat: 33.57, centerLng: -7.59, radiusKm: 40 }).expect(201);
    await ctx.http.post('/providers/vehicles').set(auth(token)).send({ type: 'SERVICE_VAN', plate: '12345-A-6', supportedVehicleTypes: [], equipment: ['JUMP_STARTER'] }).expect(201);
    await ctx.http.post('/providers/submit').set(auth(token)).expect(200);
    await ctx.http.post(`/admin/providers/${reg.body.providerId}/decision`).set(auth(admin)).send({ action: 'start_review' }).expect(201);
    await ctx.http.post(`/admin/providers/${reg.body.providerId}/decision`).set(auth(admin)).send({ action: 'approve' }).expect(201);
    await ctx.http.patch('/providers/availability').set(auth(token)).send({ status: 'EN_LIGNE', lat: 33.58, lng: -7.6 }).expect(200);
    // Connexion avec le numéro national, pays Maroc
    await ctx.http.post('/auth/login').set('X-Country', 'MA').send({ identifier: phone, password: 'Sup3rSecretPass' }).expect(200);

    const c = await ctx.newCustomer();
    const base = { location: CASA, vehicleId: c.vehicleId, category: 'BATTERY', answers: {} };
    const opts = (await ctx.http.post('/requests/options').set(auth(c.token)).send(base).expect(200)).body;
    const opt = opts.services.find((s: { service: { code: string } }) => s.service.code === 'BATTERY_START');
    expect(opt.available).toBe(true);
    expect(opt.estimate.currency).toBe('MAD');
    // Barème France × facteur 4 (même prestation, même heure, à Paris)
    const fr = (await ctx.http.post('/requests/options').set(auth(c.token)).send({ ...base, location: { ...CASA, lat: 48.8566, lng: 2.3522, city: 'Paris', postalCode: '75004', address: 'Paris', countryCode: 'FR' } }).expect(200)).body;
    const frRec = fr.services.find((s: { service: { code: string } }) => s.service.code === 'BATTERY_START').estimate;
    expect(frRec.currency).toBe('EUR');
    expect(Math.abs(opt.estimate.recommendedCents - frRec.recommendedCents * 4)).toBeLessThanOrEqual(250);
    const rec = opt.estimate.recommendedCents;
    const map = (await ctx.http.post('/requests/providers-map').set(auth(c.token)).send({ ...base, serviceId: opt.service.id }).expect(200)).body;
    expect(map.providers[0]).toMatchObject({ id: reg.body.providerId, status: 'AVAILABLE' });
    const r = (await ctx.http.post('/requests').set(auth(c.token)).send({ ...base, serviceId: opt.service.id, providerId: reg.body.providerId, displayedEstimateMaxCents: opt.estimate.maxCents }).expect(201)).body;
    const stored = await ctx.prisma.serviceRequest.findUniqueOrThrow({ where: { id: r.id ?? r.request?.id } });
    expect(stored).toMatchObject({ countryCode: 'MA', currency: 'MAD', recommendedPriceCents: rec });
    const offers = (await ctx.http.get('/providers/missions?scope=offers').set(auth(token)).expect(200)).body;
    expect(offers[0]).toMatchObject({ currency: 'MAD', recommendedPriceCents: rec });
  });

  it('pays non desservi : refus explicite', async () => {
    const c = await ctx.newCustomer();
    const res = await ctx.http.post('/requests/options').set(auth(c.token)).send({ location: { ...CASA, lat: 59.33, lng: 18.06, countryCode: 'SE' }, vehicleId: c.vehicleId, category: 'BATTERY', answers: {} });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('COUNTRY_NOT_SUPPORTED');
  });

  it('SIRET toujours contrôlé en France', async () => {
    const res = await ctx.http.post('/providers/register').send({
      accountType: 'INDEPENDENT', siret: 'ABC123',
      account: { firstName: 'A', lastName: 'B', phone: ctx.nextPhone(), email: 'ab@test.local', password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true },
    });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('SIRET_INVALID');
  });
});
