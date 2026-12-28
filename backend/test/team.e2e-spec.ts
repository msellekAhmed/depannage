/**
 * Entreprise : mise en ligne des collaborateurs (par eux-mêmes ou par le responsable), sans GPS,
 * collaborateur ajouté autorisé et validé d'office, responsable qui intervient lui-même.
 */
import { auth, Ctx } from './helpers';

jest.setTimeout(120_000);

describe('Équipe entreprise : passer un collaborateur en ligne', () => {
  const ctx = new Ctx();
  let boss: string;

  beforeAll(async () => {
    await ctx.init();
    boss = await ctx.login('patron@demo.local');
  });
  afterAll(() => ctx.close());

  it('le technicien passe en ligne depuis un ordinateur sans GPS (dernière position connue)', async () => {
    const tom = await ctx.login('tech@demo.local');
    await ctx.http.patch('/providers/availability').set(auth(tom)).send({ status: 'HORS_LIGNE' }).expect(200);
    await ctx.prisma.providerProfile.updateMany({ where: { user: { email: 'tech@demo.local' } }, data: { lastLocationAt: new Date(Date.now() - 3 * 3600_000) } });
    const on = await ctx.http.patch('/providers/availability').set(auth(tom)).send({ status: 'EN_LIGNE' }).expect(200);
    expect(on.body.availability).toBe('EN_LIGNE');
    await ctx.http.post('/providers/heartbeat').set(auth(tom)).expect(200);
  });

  it('collaborateur ajouté par le responsable : autorisé, validé, équipé, mis en ligne par le responsable', async () => {
    const phone = ctx.nextPhone();
    await ctx.http.post('/companies/me/members').set(auth(boss)).send({ firstName: 'Nina', lastName: 'Nouvelle', phone, email: `nina${phone.slice(-6)}@test.local`, role: 'TECHNICIAN' }).expect(201);
    let co = (await ctx.http.get('/companies/me').set(auth(boss)).expect(200)).body;
    const nina = co.members.find((m: { user: { firstName: string } }) => m.user.firstName === 'Nina');
    const p = co.providers.find((x: { userId: string }) => x.userId === nina.user.id);
    expect(p).toMatchObject({ authorizedByCompany: true, verificationStatus: 'APPROUVE', availability: 'HORS_LIGNE' });
    expect(p.activeVehicleId).toBeTruthy();
    expect(p.services.length).toBeGreaterThan(0);
    // Aucune position connue : centre de la zone d'intervention de l'entreprise
    co = (await ctx.http.patch(`/companies/me/members/${p.id}`).set(auth(boss)).send({ goOnline: true }).expect(200)).body;
    expect(co.providers.find((x: { id: string }) => x.id === p.id).availability).toBe('EN_LIGNE');
    const prof = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: p.id } });
    expect(prof.currentLat).toBeCloseTo(48.93);
    await ctx.http.patch(`/companies/me/members/${p.id}`).set(auth(boss)).send({ forceOffline: true }).expect(200);
  });

  it('mise en ligne refusée avec le motif quand le collaborateur n’a pas de véhicule', async () => {
    const phone = ctx.nextPhone();
    await ctx.http.post('/companies/me/members').set(auth(boss)).send({ firstName: 'Sam', lastName: 'SansCamion', phone, email: `sam${phone.slice(-6)}@test.local`, role: 'TECHNICIAN' }).expect(201);
    const co = (await ctx.http.get('/companies/me').set(auth(boss)).expect(200)).body;
    const sam = co.members.find((m: { user: { firstName: string } }) => m.user.firstName === 'Sam');
    const p = co.providers.find((x: { userId: string }) => x.userId === sam.user.id);
    const r = await ctx.http.patch(`/companies/me/members/${p.id}`).set(auth(boss)).send({ goOnline: true }).expect(422);
    expect(r.body.details.blockers).toContain('NO_ACTIVE_VEHICLE');
  });

  it('le responsable intervient aussi : profil créé, il peut passer en ligne', async () => {
    const co = (await ctx.http.post('/companies/me/me-as-technician').set(auth(boss)).expect(201)).body;
    const owner = co.members.find((m: { role: string }) => m.role === 'OWNER');
    const p = co.providers.find((x: { userId: string }) => x.userId === owner.user.id);
    expect(p).toMatchObject({ verificationStatus: 'APPROUVE', authorizedByCompany: true });
    // Véhicule : celui libéré par Nina (hors ligne)
    const boss2 = await ctx.login('patron@demo.local');
    const me = (await ctx.http.get('/providers/me').set(auth(boss2)).expect(200)).body;
    expect(me.kind).toBe('COMPANY_MEMBER');
    const vehicles = (await ctx.http.get('/companies/me').set(auth(boss2)).expect(200)).body.vehicles as Array<{ id: string; plate: string }>;
    const van = vehicles.find((v) => v.plate === 'DX200ZZ')!;
    const on = await ctx.http.patch('/providers/availability').set(auth(boss2)).send({ status: 'EN_LIGNE', vehicleId: van.id }).expect(200);
    expect(on.body.availability).toBe('EN_LIGNE');
  });
});
