/**
 * Position en direct des dépanneurs :
 *  - réception des demandes autour de sa position GPS (en plus des zones d'intervention), réglable ;
 *  - suivi du dépanneur par le client une fois la mission acceptée (position, trajet), jamais avant ;
 *  - aucune position conservée hors ligne.
 */
import { RedisService } from '../src/common/redis/redis.service';
import { JobsService } from '../src/modules/jobs/jobs.service';
import { auth, Ctx } from './helpers';

jest.setTimeout(120_000);

// Lyon : en dehors de toutes les zones d'intervention de démonstration (Paris / Île-de-France)
const LYON = { lat: 45.764, lng: 4.8357 };
const NEAR_LYON = { lat: 45.74, lng: 4.86 }; // ~3,3 km
const location = { ...LYON, address: 'Place Bellecour, 69002 Lyon', city: 'Lyon', postalCode: '69002', locationType: 'PUBLIC_ROAD', vehicleAccessible: true };

interface MapProvider { id: string; status: string; selectable: boolean; coverage: string; area: { name: string; radiusKm: number }; position: { lat: number; lng: number; source: string } }

describe('Position en direct des dépanneurs et suivi par le client', () => {
  const ctx = new Ctx();
  let pro: string;
  let paulId: string;
  let tomId: string;

  beforeAll(async () => {
    await ctx.init();
    pro = await ctx.login('pro@demo.local');
    paulId = (await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'pro@demo.local' } } })).id;
    tomId = (await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'tech@demo.local' } } })).id;
  });
  afterAll(() => ctx.close());

  const mapFor = async (token: string, vehicleId: string, loc: Record<string, unknown> = location) => {
    const base = { location: loc, vehicleId, category: 'BATTERY', answers: {} };
    const opts = await ctx.http.post('/requests/options').set(auth(token)).send(base).expect(200);
    const opt = opts.body.services.find((s: { service: { code: string } }) => s.service.code === 'BATTERY_START');
    const map = await ctx.http.post('/requests/providers-map').set(auth(token)).send({ ...base, serviceId: opt.service.id }).expect(200);
    return { available: opt.available as boolean, providers: map.body.providers as MapProvider[] };
  };
  const clearThrottle = async (requestId: string) => ctx.get(RedisService).client.del(`track-throttle:${requestId}`);

  it('sans position GPS récente : seules les zones d’intervention comptent', async () => {
    const c = await ctx.newCustomer();
    const before = await mapFor(c.token, c.vehicleId);
    expect(before.providers).toHaveLength(0);
    expect(before.available).toBe(false);
    const me = await ctx.http.get('/providers/me').set(auth(pro)).expect(200);
    // Position de démonstration sans origine connue : pas de couverture « en direct »
    expect(me.body.liveLocation).toMatchObject({ enabled: true, radiusKm: 30, active: false });
  });

  it('position GPS envoyée : le dépanneur reçoit les demandes autour de lui, même hors de ses zones', async () => {
    const res = await ctx.http.post('/providers/location').set(auth(pro)).send(NEAR_LYON).expect(200);
    expect(res.body).toMatchObject({ ok: true, stored: true, tracking: false });
    const me = await ctx.http.get('/providers/me').set(auth(pro)).expect(200);
    expect(me.body.liveLocation).toMatchObject({ enabled: true, radiusKm: 30, source: 'GPS', active: true });

    const c = await ctx.newCustomer();
    const { available, providers } = await mapFor(c.token, c.vehicleId);
    expect(available).toBe(true);
    expect(providers.map((p) => p.id)).toEqual([paulId]); // Tom n'a pas de position GPS à Lyon
    expect(providers[0]).toMatchObject({ status: 'AVAILABLE', selectable: true, coverage: 'LIVE', area: { name: 'Autour de sa position actuelle', radiusKm: 30 } });
    // Position et centre du rayon arrondis (vie privée) tant que la mission n'est pas acceptée
    expect(providers[0].position).toEqual({ lat: 45.74, lng: 4.86, source: 'LIVE' });

    // Toujours visible dans sa zone de Paris (zone d'intervention)
    const paris = await mapFor(c.token, c.vehicleId, { ...location, lat: 48.8566, lng: 2.3522, address: 'Paris', city: 'Paris', postalCode: '75004' });
    expect(paris.providers.find((p) => p.id === paulId)).toMatchObject({ coverage: 'AREA' });
  });

  it('au-delà de la distance choisie, sur autoroute, ou réglage désactivé : pas de demande', async () => {
    const c = await ctx.newCustomer();
    // Grenoble : ~95 km
    const far = await mapFor(c.token, c.vehicleId, { ...location, lat: 45.1885, lng: 5.7245, address: 'Grenoble', city: 'Grenoble', postalCode: '38000' });
    expect(far.providers).toHaveLength(0);
    // Autoroute : réservée aux zones autorisées (agrément)
    const highway = await mapFor(c.token, c.vehicleId, { ...location, locationType: 'HIGHWAY' });
    expect(highway.providers).toHaveLength(0);

    await ctx.http.patch('/providers/live-location').set(auth(pro)).send({ radiusKm: 500 }).expect(400);
    await ctx.http.patch('/providers/live-location').set(auth(pro)).send({ radiusKm: 'x' }).expect(400);
    // Rayon réduit à 2 km : la panne (≈ 3,3 km) n'est plus couverte
    expect((await ctx.http.patch('/providers/live-location').set(auth(pro)).send({ radiusKm: 2 }).expect(200)).body).toEqual({ liveLocationEnabled: true, liveRadiusKm: 2 });
    expect((await mapFor(c.token, c.vehicleId)).providers).toHaveLength(0);
    // Rayon élargi : Grenoble couvert
    await ctx.http.patch('/providers/live-location').set(auth(pro)).send({ radiusKm: 120 }).expect(200);
    expect((await mapFor(c.token, c.vehicleId, { ...location, lat: 45.1885, lng: 5.7245 })).providers.map((p) => p.id)).toEqual([paulId]);
    // Désactivé : seules les zones comptent
    await ctx.http.patch('/providers/live-location').set(auth(pro)).send({ enabled: false }).expect(200);
    expect((await mapFor(c.token, c.vehicleId)).providers).toHaveLength(0);
    expect((await ctx.http.get('/providers/me').set(auth(pro)).expect(200)).body.liveLocation.active).toBe(false);
    await ctx.http.patch('/providers/live-location').set(auth(pro)).send({ enabled: true, radiusKm: 30 }).expect(200);
    expect((await mapFor(c.token, c.vehicleId)).providers).toHaveLength(1);
  });

  it('position trop ancienne : plus de demande autour de soi', async () => {
    const c = await ctx.newCustomer();
    await ctx.prisma.providerProfile.update({ where: { id: paulId }, data: { lastLocationAt: new Date(Date.now() - 10 * 60_000) } });
    expect((await mapFor(c.token, c.vehicleId)).providers).toHaveLength(0);
    expect((await ctx.http.get('/providers/me').set(auth(pro)).expect(200)).body.liveLocation.active).toBe(false);
    await ctx.http.post('/providers/location').set(auth(pro)).send(NEAR_LYON).expect(200);
    expect((await mapFor(c.token, c.vehicleId)).providers).toHaveLength(1);
  });

  it('attribution automatique autour de la position, puis suivi du dépanneur par le client', async () => {
    const c = await ctx.newCustomer();
    const { requestId } = await ctx.order(c.token, c.vehicleId, 'BATTERY_START', { location });
    const offer = await ctx.pendingOffer(requestId);
    expect(offer?.providerId).toBe(paulId);

    // Avant acceptation : aucune position du dépanneur communiquée au client
    let d = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(d.tracking).toBeNull();
    expect(d.trail).toEqual([]);

    await ctx.http.post(`/providers/missions/${offer!.id}/accept`).set(auth(pro)).send({}).expect(200);
    // Juste après l'acceptation : dernière position GPS du dépanneur, sans attendre l'écran de mission
    d = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(d.status).toBe('ACCEPTED');
    expect(d.tracking).toMatchObject(NEAR_LYON);
    expect(d.trail).toEqual([]);

    // Position envoyée par le tableau de bord du pro (en mission) : transmise au suivi du client
    await clearThrottle(requestId);
    const p1 = { lat: 45.755, lng: 4.845 };
    const r1 = await ctx.http.post('/providers/location').set(auth(pro)).send(p1).expect(200);
    expect(r1.body).toMatchObject({ stored: true, tracking: true });
    expect(r1.body.etaSeconds).toBeGreaterThan(0);
    d = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(d.tracking).toMatchObject(p1);
    expect(d.tracking.etaSeconds).toBeGreaterThan(0);
    expect(d.trail).toEqual([[p1.lat, p1.lng]]);

    // Points trop rapprochés : position du pro à jour, mais pas de nouveau point de trajet
    const p2 = { lat: 45.758, lng: 4.842 };
    await ctx.http.post('/providers/location').set(auth(pro)).send(p2).expect(200);
    expect((await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } })).currentLat).toBe(p2.lat);
    expect((await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body.trail).toHaveLength(1);

    // Écran de mission : en route, le trajet s'allonge et l'heure d'arrivée est recalculée
    await ctx.http.post(`/interventions/${requestId}/departure`).set(auth(pro)).expect(200);
    await clearThrottle(requestId);
    const p3 = { lat: 45.761, lng: 4.839 };
    const r3 = await ctx.http.post(`/interventions/${requestId}/location`).set(auth(pro)).send({ ...p3, heading: 300, speed: 8 }).expect(200);
    expect(r3.body.accepted).toBe(true);
    d = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(d.status).toBe('EN_ROUTE');
    expect(d.tracking).toMatchObject({ ...p3, heading: 300, speed: 8 });
    expect(d.trail).toEqual([[p1.lat, p1.lng], [p3.lat, p3.lng]]);

    // Un autre client n'a pas accès au suivi
    const other = await ctx.newCustomer();
    await ctx.http.get(`/requests/${requestId}`).set(auth(other.token)).expect(404);

    // Fin de mission : suivi arrêté
    await ctx.prisma.serviceRequest.update({ where: { id: requestId }, data: { status: 'CANCELLED' } });
    d = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(d.tracking).toBeNull();
    expect(d.trail).toEqual([]);
    await ctx.prisma.providerProfile.update({ where: { id: paulId }, data: { availability: 'EN_LIGNE' } });
  });

  it('hors ligne : la position n’est pas conservée ; mise en ligne avec GPS = position en direct', async () => {
    await ctx.http.patch('/providers/availability').set(auth(pro)).send({ status: 'HORS_LIGNE' }).expect(200);
    const before = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } });
    const res = await ctx.http.post('/providers/location').set(auth(pro)).send({ lat: 44.84, lng: -0.58 }).expect(200);
    expect(res.body).toMatchObject({ stored: false });
    const after = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } });
    expect(after.currentLat).toBe(before.currentLat);
    expect(after.lastLocationAt?.getTime()).toBe(before.lastLocationAt?.getTime());

    // Mise en ligne sans GPS (ordinateur) : dernière position, origine conservée
    await ctx.http.patch('/providers/availability').set(auth(pro)).send({ status: 'EN_LIGNE' }).expect(200);
    expect((await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } })).locationSource).toBe('GPS');
    // Mise en ligne avec la position de l'appareil
    await ctx.http.patch('/providers/availability').set(auth(pro)).send({ status: 'HORS_LIGNE' }).expect(200);
    await ctx.http.patch('/providers/availability').set(auth(pro)).send({ status: 'EN_LIGNE', lat: 44.84, lng: -0.58 }).expect(200);
    const p = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } });
    expect(p).toMatchObject({ currentLat: 44.84, currentLng: -0.58, locationSource: 'GPS', availability: 'EN_LIGNE' });
    // Collaborateur sans position GPS : mis en ligne au centre de sa zone (origine « zone »)
    const tom = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: tomId } });
    expect(tom.locationSource).toBeNull();
  });

  it('en ligne, il le reste (application en arrière-plan, plus de position depuis des heures) jusqu’à ce qu’il change lui-même', async () => {
    await ctx.http.patch('/providers/availability').set(auth(pro)).send({ status: 'EN_LIGNE' }).expect(200);
    await ctx.prisma.providerProfile.update({ where: { id: paulId }, data: { lastLocationAt: new Date(Date.now() - 6 * 3_600_000) } });
    // Aucune tâche planifiée ne le met hors ligne
    const jobs = ctx.get(JobsService) as unknown as Record<string, unknown>;
    expect(jobs.offlineStaleProviders).toBeUndefined();
    await ctx.get(JobsService).purgeLocations();
    let p = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } });
    expect(p.availability).toBe('EN_LIGNE');
    expect(p.currentLat).not.toBeNull();
    // Toujours en ligne dans son espace ; le signal de présence ne change rien
    await ctx.http.post('/providers/heartbeat').set(auth(pro)).expect(200);
    expect((await ctx.http.get('/providers/me').set(auth(pro)).expect(200)).body.availability).toBe('EN_LIGNE');
    // Lui seul le change
    await ctx.http.patch('/providers/availability').set(auth(pro)).send({ status: 'HORS_LIGNE' }).expect(200);
    p = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } });
    expect(p.availability).toBe('HORS_LIGNE');
    await ctx.prisma.providerProfile.update({ where: { id: paulId }, data: { availability: 'EN_LIGNE', lastLocationAt: new Date() } });
  });
});
