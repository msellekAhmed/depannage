/**
 * Mode « lancement » (paramètre providers.documentsRequired = false, par défaut) : inscription facilitée.
 * Les justificatifs de base ne bloquent ni la soumission, ni la validation, ni les missions ; un rappel
 * liste ceux qui manquent. L'agrément autoroute reste exigé pour les interventions sur autoroute.
 */
import { auth, Ctx } from './helpers';

jest.setTimeout(120_000);

describe('Inscription facilitée des dépanneurs (justificatifs facultatifs)', () => {
  const ctx = new Ctx();
  let admin: string;
  let token: string;
  let providerId: string;

  beforeAll(async () => {
    await ctx.init();
    admin = await ctx.login('admin@demo.local', true);
  });
  afterAll(() => ctx.close());

  it('dossier soumis sans aucun justificatif, avec rappel des documents manquants', async () => {
    const phone = ctx.nextPhone();
    const reg = await ctx.http.post('/providers/register').send({
      accountType: 'INDEPENDENT', siret: '22233344400055', legalStatus: 'Micro-entreprise', address: '8 rue Test, 69003 Lyon',
      account: { firstName: 'Léo', lastName: 'Léger', phone, email: 'leo@test.local', password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true },
    }).expect(201);
    token = (await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200)).body.accessToken;
    providerId = reg.body.providerId;
    const services = (await ctx.http.get('/catalog/services').expect(200)).body as Array<{ id: string; code: string }>;
    // Le minimum utile reste demandé : prestations, zone et véhicule (sans eux, aucune mission possible)
    const incomplete = await ctx.http.post('/providers/submit').set(auth(token)).expect(422);
    expect(incomplete.body.details.missing).not.toContain('documents');
    await ctx.http.put('/providers/services').set(auth(token)).send({ serviceIds: [services.find((s) => s.code === 'BATTERY_START')!.id] }).expect(200);
    await ctx.http.post('/providers/areas').set(auth(token)).send({ name: 'Lyon', centerLat: 45.76, centerLng: 4.84, radiusKm: 30 }).expect(201);
    await ctx.http.post('/providers/vehicles').set(auth(token)).send({ type: 'SERVICE_VAN', plate: 'LL111LL', supportedVehicleTypes: [], equipment: ['JUMP_STARTER'] }).expect(201);
    const sub = await ctx.http.post('/providers/submit').set(auth(token)).expect(200);
    expect(sub.body.status).toBe('SOUMIS');
    const me = (await ctx.http.get('/providers/me').set(auth(token)).expect(200)).body;
    expect(me.documentsRequired).toBe(false);
    expect(me.missingDocuments).toEqual(expect.arrayContaining(['ID_CARD', 'DRIVING_LICENSE', 'KBIS', 'INSURANCE_RC_PRO', 'VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE']));
  });

  it('validation par l’administrateur sans justificatif, avertissement sur la fiche', async () => {
    await ctx.http.post(`/admin/providers/${providerId}/decision`).set(auth(admin)).send({ action: 'start_review' }).expect(201);
    const fiche = (await ctx.http.get(`/admin/providers/${providerId}`).set(auth(admin)).expect(200)).body;
    expect(fiche.missingDocuments).toContain('KBIS');
    expect(fiche.blockers.some((b: string) => b.startsWith('MISSING_DOC_'))).toBe(false);
    // Pays anglophone : message en anglais
    await ctx.prisma.user.updateMany({ where: { providerProfile: { id: providerId } }, data: { countryCode: 'GB' } });
    await ctx.http.post(`/admin/providers/${providerId}/decision`).set(auth(admin)).send({ action: 'approve' }).expect(201);
    const notifs = (await ctx.http.get('/notifications').set(auth(token)).expect(200)).body as Array<{ type: string; title: string; body: string }>;
    expect(notifs[0]).toMatchObject({ type: 'PROVIDER_VERIFICATION', title: 'Your roadside technician account is approved ✅' });
    expect(notifs[0].body).toContain('Good news Léo! Your profile is approved');
    // Maroc, Algérie, Tunisie : message en arabe (réactivation après suspension)
    await ctx.prisma.user.updateMany({ where: { providerProfile: { id: providerId } }, data: { countryCode: 'MA' } });
    await ctx.http.post(`/admin/providers/${providerId}/decision`).set(auth(admin)).send({ action: 'suspend', reason: 'Contrôle' }).expect(201);
    await ctx.http.post(`/admin/providers/${providerId}/decision`).set(auth(admin)).send({ action: 'reactivate' }).expect(201);
    const ar = (await ctx.http.get('/notifications').set(auth(token)).expect(200)).body[0];
    expect(ar).toMatchObject({ type: 'PROVIDER_VERIFICATION', title: 'حسابك نشط من جديد ✅' });
    await ctx.prisma.user.updateMany({ where: { providerProfile: { id: providerId } }, data: { countryCode: 'FR' } });
  });

  it('le dépanneur passe en ligne et apparaît disponible sur la carte des clients', async () => {
    const on = await ctx.http.patch('/providers/availability').set(auth(token)).send({ status: 'EN_LIGNE', lat: 45.76, lng: 4.84 }).expect(200);
    expect(on.body.availability).toBe('EN_LIGNE');
    const c = await ctx.newCustomer();
    const base = { location: { lat: 45.765, lng: 4.835, address: 'Lyon 1er', postalCode: '69001', city: 'Lyon', locationType: 'PUBLIC_ROAD', vehicleAccessible: true }, vehicleId: c.vehicleId, category: 'BATTERY', answers: {} };
    const opts = await ctx.http.post('/requests/options').set(auth(c.token)).send(base).expect(200);
    const opt = opts.body.services.find((s: { service: { code: string } }) => s.service.code === 'BATTERY_START');
    const map = await ctx.http.post('/requests/providers-map').set(auth(c.token)).send({ ...base, serviceId: opt.service.id }).expect(200);
    expect(map.body.providers.find((p: { id: string }) => p.id === providerId)).toMatchObject({ status: 'AVAILABLE', selectable: true });
    // Autoroute : agrément toujours obligatoire (réglementation)
    const hw = await ctx.http.post('/requests/providers-map').set(auth(c.token)).send({ ...base, location: { ...base.location, locationType: 'HIGHWAY' }, serviceId: opt.service.id }).expect(200);
    expect(hw.body.providers.find((p: { id: string }) => p.id === providerId)).toBeUndefined();
  });

  it('entreprise : dossier soumis sans Kbis ni attestation', async () => {
    const phone = ctx.nextPhone();
    const reg = await ctx.http.post('/providers/register').send({
      accountType: 'COMPANY',
      account: { firstName: 'Iris', lastName: 'Patronne', phone, email: 'iris@test.local', password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true },
      company: { legalName: 'Remorquage Facile SAS', siret: '77788899900011', headOfficeAddress: '2 rue B, 33000 Bordeaux', legalRepresentative: 'Iris Patronne', billingEmail: 'compta@facile.local', billingAddress: '2 rue B, 33000 Bordeaux' },
    }).expect(201);
    const boss = (await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200)).body.accessToken;
    await ctx.http.post('/companies/me/vehicles').set(auth(boss)).send({ type: 'FLATBED_TRUCK', plate: 'BB222BB', supportedVehicleTypes: [], equipment: ['FLATBED'] }).expect(201);
    await ctx.http.post('/companies/me/areas').set(auth(boss)).send({ name: 'Bordeaux', centerLat: 44.84, centerLng: -0.58, radiusKm: 30 }).expect(201);
    // Conducteur ajouté avant la validation : son dossier suit celui de l'entreprise
    await ctx.http.post('/companies/me/members').set(auth(boss)).send({ firstName: 'Hugo', lastName: 'Chauffeur', phone: ctx.nextPhone(), email: 'hugo@test.local', role: 'TECHNICIAN' }).expect(201);
    const sub = await ctx.http.post('/companies/me/submit').set(auth(boss)).expect(200);
    expect(sub.body.status).toBe('SOUMIS');
    const company = await ctx.prisma.company.findUniqueOrThrow({ where: { siret: '77788899900011' } });
    await ctx.http.post(`/admin/companies/${company.id}/decision`).set(auth(admin)).send({ action: 'start_review' }).expect(201);
    await ctx.http.post(`/admin/companies/${company.id}/decision`).set(auth(admin)).send({ action: 'approve' }).expect(201);
    const bossNotif = (await ctx.http.get('/notifications').set(auth(boss)).expect(200)).body[0];
    expect(bossNotif).toMatchObject({ type: 'COMPANY_VERIFICATION', title: 'Votre entreprise est validée ✅' });
    expect(bossNotif.body).toContain('Remorquage Facile SAS est approuvée');
    const hugo = await ctx.prisma.user.findFirstOrThrow({ where: { email: 'hugo@test.local' }, include: { providerProfile: true, notifications: { orderBy: { createdAt: 'desc' } } } });
    expect(hugo.providerProfile?.verificationStatus).toBe('APPROUVE');
    expect(hugo.notifications[0]).toMatchObject({ type: 'PROVIDER_VERIFICATION', title: 'Votre compte dépanneur est validé ✅' });
  });
});
