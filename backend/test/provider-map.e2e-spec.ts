/**
 * Choix du dépanneur par le client sur la carte : dépanneurs couvrant le lieu, disponibilité,
 * prix approximatif, proposition ciblée, nouveau choix après refus / absence de réponse,
 * repli sur l'attribution automatique.
 */
import { MatchingService } from '../src/modules/matching/matching.service';
import { auth, Ctx, PARIS } from './helpers';

jest.setTimeout(120_000);

interface MapProvider { id: string; name: string; status: string; unsuitableReason: string | null; selectable: boolean; alreadyContacted: boolean; approxPriceCents: number | null; approxMinCents: number | null; approxMaxCents: number | null; priceBasis: string; etaSeconds: number | null; position: { lat: number; lng: number; source: string }; area: { name: string } }

describe('Carte des dépanneurs et choix par le client', () => {
  const ctx = new Ctx();
  let pro: string; // Paul (indépendant)
  let tech: string; // Tom (plateau, entreprise)
  let paulId: string;
  let tomId: string;
  const location = { ...PARIS, address: '1 place de l’Hôtel de Ville, 75004 Paris', city: 'Paris', postalCode: '75004', locationType: 'PUBLIC_ROAD', vehicleAccessible: true };

  beforeAll(async () => {
    await ctx.init();
    pro = await ctx.login('pro@demo.local');
    tech = await ctx.login('tech@demo.local');
    paulId = (await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'pro@demo.local' } } })).id;
    tomId = (await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'tech@demo.local' } } })).id;
  });
  afterAll(() => ctx.close());

  const mapFor = async (token: string, vehicleId: string, code: string, loc = location) => {
    const base = { location: loc, vehicleId, category: 'BATTERY', answers: {} };
    const opts = await ctx.http.post('/requests/options').set(auth(token)).send(base).expect(200);
    const opt = opts.body.services.find((s: { service: { code: string } }) => s.service.code === code);
    const map = await ctx.http.post('/requests/providers-map').set(auth(token)).send({ ...base, serviceId: opt.service.id }).expect(200);
    return { base, opt, map: map.body as { estimate: { minCents: number; maxCents: number; recommendedCents: number }; providers: MapProvider[]; summary: { available: number; busy: number; unsuitable: number; offline: number } } };
  };

  it('affiche les dépanneurs couvrant le lieu avec disponibilité et prix approximatif', async () => {
    const c = await ctx.newCustomer();
    const { opt, map } = await mapFor(c.token, c.vehicleId, 'BATTERY_START');
    expect(opt.available).toBe(true);
    expect(opt.coveringProviders).toBe(2);
    expect(map.providers.map((p) => p.id).sort()).toEqual([paulId, tomId].sort());
    const paul = map.providers.find((p) => p.id === paulId)!;
    expect(paul).toMatchObject({ name: 'Paul D.', status: 'AVAILABLE', selectable: true, alreadyContacted: false, priceBasis: 'REFERENCE' });
    expect(paul.approxPriceCents).toBe(map.estimate.recommendedCents);
    // Sans historique : la fourchette du dépanneur est celle de l'estimation
    expect([paul.approxMinCents, paul.approxMaxCents]).toEqual([map.estimate.minCents, map.estimate.maxCents]);
    expect(paul.etaSeconds).toBeGreaterThan(0);
    // Position arrondie au centième de degré (vie privée)
    expect(Math.round(paul.position.lat * 100) / 100).toBe(paul.position.lat);
    expect(map.summary).toEqual({ available: 2, busy: 0, unsuitable: 0, offline: 0 });
    // Hors des zones couvertes : aucun dépanneur
    const far = await mapFor(c.token, c.vehicleId, 'BATTERY_START', { ...location, lat: 43.6, lng: 1.44, postalCode: '31000', city: 'Toulouse', address: 'Toulouse' });
    expect(far.map.providers).toHaveLength(0);
    expect(far.opt.available).toBe(false);
  });

  it('dépanneur hors ligne ou en mission : visible mais non sélectionnable', async () => {
    const c = await ctx.newCustomer();
    await ctx.prisma.providerProfile.update({ where: { id: paulId }, data: { availability: 'HORS_LIGNE' } });
    await ctx.prisma.providerProfile.update({ where: { id: tomId }, data: { availability: 'OCCUPE' } });
    try {
      const { base, opt, map } = await mapFor(c.token, c.vehicleId, 'BATTERY_START');
      expect(map.providers.find((p) => p.id === paulId)).toMatchObject({ status: 'OFFLINE', selectable: false });
      expect(map.providers.find((p) => p.id === paulId)!.position.source).toBe('AREA');
      expect(map.providers.find((p) => p.id === tomId)).toMatchObject({ status: 'BUSY', selectable: false });
      expect(map.summary).toEqual({ available: 0, busy: 1, unsuitable: 0, offline: 1 });
      expect(opt.available).toBe(false);
      const res = await ctx.http.post('/requests').set(auth(c.token)).send({ ...base, serviceId: opt.service.id, providerId: paulId });
      expect(res.status).toBe(422);
    } finally {
      await ctx.prisma.providerProfile.updateMany({ where: { id: { in: [paulId, tomId] } }, data: { availability: 'EN_LIGNE', lastLocationAt: new Date() } });
    }
  });

  it('en ligne mais pas pour cette prestation : motif affiché (véhicule ou justificatif), jamais « hors ligne »', async () => {
    const c = await ctx.newCustomer();
    const paul = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: paulId } });
    const service = await ctx.prisma.service.findUniqueOrThrow({ where: { code: 'BATTERY_START' } });
    // Véhicule actif sans booster (un autre véhicule équipé existe)
    const small = await ctx.prisma.providerVehicle.create({ data: { ownerProviderId: paulId, type: 'CAR', plate: 'PX999ZZ', supportedVehicleTypes: [], equipment: ['JACK'] } });
    await ctx.prisma.providerProfile.update({ where: { id: paulId }, data: { activeVehicleId: small.id } });
    try {
      const { map } = await mapFor(c.token, c.vehicleId, 'BATTERY_START');
      expect(map.providers.find((p) => p.id === paulId)).toMatchObject({ status: 'UNSUITABLE', unsuitableReason: 'VEHICLE', selectable: false });
    } finally {
      await ctx.prisma.providerProfile.update({ where: { id: paulId }, data: { activeVehicleId: paul.activeVehicleId } });
    }
    // Justificatif exigé par la prestation (ex. certificat de remorquage) : Paul ne l'a pas, l'entreprise de Tom oui
    await ctx.prisma.service.update({ where: { id: service.id }, data: { requiredDocuments: ['PROFESSIONAL_CERTIFICATE'] } });
    const admin = await ctx.login('admin@demo.local', true);
    try {
      // Mode lancement (par défaut) : Paul reste disponible et sollicitable, seul un rappel lui est affiché
      let { map } = await mapFor(c.token, c.vehicleId, 'BATTERY_START');
      expect(map.providers.find((p) => p.id === paulId)).toMatchObject({ status: 'AVAILABLE', unsuitableReason: null, selectable: true });
      const me = (await ctx.http.get('/providers/me').set(auth(pro)).expect(200)).body;
      expect(me.serviceDocumentGaps).toEqual([expect.objectContaining({ code: 'BATTERY_START', missing: ['PROFESSIONAL_CERTIFICATE'] })]);
      const eligible = await ctx.app.get(MatchingService).eligibleCandidates({ lat: PARIS.lat, lng: PARIS.lng, service, locationType: 'PUBLIC_ROAD', vehicle: { type: 'SEDAN', motorisation: 'PETROL' } } as never, 30);
      expect(eligible.map((e) => e.provider.id)).toContain(paulId);

      // Mode strict (justificatifs obligatoires) : Paul est indiqué « non adapté », motif justificatif
      await ctx.http.patch('/admin/settings').set(auth(admin)).send({ values: { 'providers.documentsRequired': true } }).expect(200);
      ({ map } = await mapFor(c.token, c.vehicleId, 'BATTERY_START'));
      expect(map.providers.find((p) => p.id === paulId)).toMatchObject({ status: 'UNSUITABLE', unsuitableReason: 'DOCUMENTS', selectable: false });
    } finally {
      await ctx.http.patch('/admin/settings').set(auth(admin)).send({ values: { 'providers.documentsRequired': false } }).expect(200);
      await ctx.prisma.service.update({ where: { id: service.id }, data: { requiredDocuments: [] } });
    }
  });

  it('proposition au seul dépanneur choisi, nouveau choix après refus, acceptation', async () => {
    const c = await ctx.newCustomer();
    const { base, opt, map } = await mapFor(c.token, c.vehicleId, 'BATTERY_START');
    const created = await ctx.http.post('/requests').set(auth(c.token))
      .send({ ...base, serviceId: opt.service.id, providerId: paulId, displayedEstimateMaxCents: map.estimate.maxCents }).expect(201);
    const requestId = created.body.id as string;

    // Seul Paul est sollicité, avec un délai de réponse allongé
    const offer = await ctx.pendingOffer(requestId);
    expect(offer!.providerId).toBe(paulId);
    expect(offer!.expiresAt.getTime() - Date.now()).toBeGreaterThan(100_000);
    let detail = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(detail.selection).toMatchObject({ awaitingChoice: false, provider: { id: paulId, name: 'Paul D.' } });
    expect(detail.selection.responseExpiresAt).toBeTruthy();

    // Paul refuse → pas de bascule automatique vers Tom : le client choisit
    await ctx.http.post(`/providers/missions/${offer!.id}/reject`).set(auth(pro)).send({ reason: 'Indisponible' }).expect(200);
    expect(await ctx.pendingOffer(requestId)).toBeNull();
    detail = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(detail.status).toBe('SEARCHING');
    expect(detail.selection).toMatchObject({ awaitingChoice: true, provider: null, declinedCount: 1 });
    expect(await ctx.prisma.notification.findFirst({ where: { userId: c.userId, type: 'CHOOSE_PROVIDER' } })).not.toBeNull();

    // Paul apparaît comme déjà sollicité ; Tom reste disponible
    const again = (await ctx.http.get(`/requests/${requestId}/providers-map`).set(auth(c.token)).expect(200)).body as { providers: MapProvider[] };
    expect(again.providers.find((p) => p.id === paulId)).toMatchObject({ alreadyContacted: true, selectable: false });
    expect(again.providers.find((p) => p.id === tomId)).toMatchObject({ selectable: true });
    await ctx.http.post(`/requests/${requestId}/select-provider`).set(auth(c.token)).send({ providerId: paulId }).expect(422);

    // Choix de Tom → proposition → acceptation à un prix annoncé
    await ctx.http.post(`/requests/${requestId}/select-provider`).set(auth(c.token)).send({ providerId: tomId }).expect(200);
    await ctx.http.post(`/requests/${requestId}/select-provider`).set(auth(c.token)).send({ providerId: tomId }).expect(409);
    const second = await ctx.pendingOffer(requestId);
    expect(second!.providerId).toBe(tomId);
    await ctx.http.post(`/providers/missions/${second!.id}/accept`).set(auth(tech)).send({ priceCents: 9_000 }).expect(200);
    detail = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(detail.status).toBe('ACCEPTED');
    expect(detail.provider.firstName).toBe('Tom');
    expect(detail.payment.agreedPriceCents).toBe(9_000);
    const events = (await ctx.http.get(`/requests/${requestId}/events`).set(auth(c.token)).expect(200)).body.map((e: { type: string }) => e.type);
    expect(events).toEqual(expect.arrayContaining(['offer.rejected', 'selection.released', 'selection.chosen', 'offer.accepted', 'price.announced']));
    await ctx.http.post(`/requests/${requestId}/cancel`).set(auth(c.token)).send({ reason: 'Fin du test' }).expect(200);
  });

  it('sans réponse du dépanneur choisi → nouveau choix, puis attribution automatique', async () => {
    const c = await ctx.newCustomer();
    const { base, opt } = await mapFor(c.token, c.vehicleId, 'BATTERY_START');
    const requestId = (await ctx.http.post('/requests').set(auth(c.token)).send({ ...base, serviceId: opt.service.id, providerId: tomId }).expect(201)).body.id;
    const offer = await ctx.pendingOffer(requestId);
    await ctx.prisma.missionOffer.update({ where: { id: offer!.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await ctx.get(MatchingService).expireOffers();
    let detail = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(detail.selection.awaitingChoice).toBe(true);
    const released = await ctx.prisma.interventionEvent.findFirstOrThrow({ where: { requestId, type: 'selection.released' } });
    expect(released.payload).toMatchObject({ providerId: tomId, reason: 'NO_ANSWER' });

    // « Laisser la plateforme choisir » → attribution automatique au meilleur candidat restant
    await ctx.http.post(`/requests/${requestId}/auto-dispatch`).set(auth(c.token)).expect(200);
    const next = await ctx.pendingOffer(requestId);
    expect(next!.providerId).toBe(paulId);
    detail = (await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200)).body;
    expect(detail.selection).toBeNull();
    await ctx.http.post(`/requests/${requestId}/cancel`).set(auth(c.token)).send({ reason: 'Fin du test' }).expect(200);
  });

  it('prix approximatif ajusté selon l’historique du dépanneur', async () => {
    const c = await ctx.newCustomer();
    const { map } = await mapFor(c.token, c.vehicleId, 'BATTERY_START');
    const rec = map.estimate.recommendedCents;
    // Deux missions passées de Paul, encaissées à 90 % du prix recommandé
    const svc = await ctx.prisma.service.findFirstOrThrow({ where: { code: 'BATTERY_START' } });
    for (let i = 0; i < 2; i++) {
      const r = await ctx.prisma.serviceRequest.create({
        data: {
          reference: `HIST-${i}-${Date.now()}`, customerId: c.userId, vehicleId: c.vehicleId, serviceId: svc.id, category: 'BATTERY', locationType: 'PUBLIC_ROAD',
          lat: PARIS.lat, lng: PARIS.lng, address: 'Paris', status: 'COMPLETED', assignedProviderId: paulId, recommendedPriceCents: 10_000,
        },
      });
      await ctx.prisma.intervention.create({ data: { requestId: r.id, providerId: paulId, finalPriceCents: 9_000 } });
    }
    const after = (await mapFor(c.token, c.vehicleId, 'BATTERY_START')).map.providers.find((p) => p.id === paulId)!;
    expect(after.priceBasis).toBe('HISTORY');
    expect(after.approxPriceCents).toBe(Math.round((rec * 0.9) / 500) * 500);
    // Fourchette propre au dépanneur : plus basse que l'estimation (il encaisse 10 % de moins en moyenne)
    expect(after.approxMinCents!).toBeLessThanOrEqual(after.approxPriceCents!);
    expect(after.approxMaxCents!).toBeGreaterThanOrEqual(after.approxPriceCents!);
    expect(after.approxMaxCents!).toBeLessThan(map.estimate.maxCents);
    expect(after.approxMinCents! % 500).toBe(0);
  });
});
