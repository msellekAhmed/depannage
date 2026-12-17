/**
 * Recette automatisée — scénarios obligatoires du cahier des charges (§28, T01 → T20)
 * sur PostgreSQL/PostGIS + Redis réels, passerelle de paiement simulée (webhooks signés).
 */
import { authenticator } from 'otplib';
import { DEV_ADMIN_TOTP_SECRET } from '../prisma/seed-data';
import { FakeGateway } from '../src/modules/payments/payment-test-exports';
import { JobsService } from '../src/modules/jobs/jobs.service';
import { MatchingService } from '../src/modules/matching/matching.service';
import { auth, Ctx, JPEG, PDF } from './helpers';

jest.setTimeout(120_000);

describe('Marketplace de dépannage — recette e2e', () => {
  const ctx = new Ctx();
  let admin: string;
  let pro: string; // Paul, indépendant (Paris)
  let tech: string; // Tom, collaborateur entreprise (plateau)

  beforeAll(async () => {
    await ctx.init();
    admin = await ctx.login('admin@demo.local', true);
    pro = await ctx.login('pro@demo.local');
    tech = await ctx.login('tech@demo.local');
  });
  afterAll(() => ctx.close());

  // ─────────────────────────── Comptes ───────────────────────────

  it('T01 — création d’un compte client avec vérification OTP', async () => {
    const phone = ctx.nextPhone();
    const reg = await ctx.http.post('/auth/register').send({ firstName: 'Léa', lastName: 'Martin', phone, email: 'lea@test.local', password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true }).expect(201);
    expect(reg.body.devCode).toMatch(/^\d{6}$/);
    await ctx.http.post('/auth/verify-phone').send({ phone, code: '000000' === reg.body.devCode ? '111111' : '000000' }).expect(400);
    const ok = await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200);
    const me = await ctx.http.get('/customers/me').set(auth(ok.body.accessToken)).expect(200);
    expect(me.body).toMatchObject({ firstName: 'Léa', phoneVerified: true });
    // CGU obligatoires
    await ctx.http.post('/auth/register').send({ firstName: 'X', lastName: 'Y', phone: ctx.nextPhone(), email: 'x@test.local', password: 'Sup3rSecretPass', acceptTerms: false, acceptPrivacy: true }).expect(400);
    // Rotation du refresh token + détection de réutilisation
    const r1 = await ctx.http.post('/auth/refresh').send({ refreshToken: ok.body.refreshToken }).expect(200);
    await ctx.http.post('/auth/refresh').send({ refreshToken: ok.body.refreshToken }).expect(401);
    await ctx.http.post('/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(401); // toutes les sessions révoquées
  });

  it('T01b — commande sans compte : profil temporaire vérifié', async () => {
    const phone = ctx.nextPhone();
    const s = await ctx.http.post('/auth/guest/start').send({ firstName: 'Invité', lastName: 'Pressé', phone, acceptTerms: true, acceptPrivacy: true }).expect(201);
    const v = await ctx.http.post('/auth/guest/verify').send({ phone, code: s.body.devCode }).expect(200);
    expect(v.body.user.isGuest).toBe(true);
  });

  it('verrouille le compte après 5 échecs de connexion (§24)', async () => {
    const c = await ctx.newCustomer();
    for (let i = 0; i < 5; i++) await ctx.http.post('/auth/login').send({ identifier: c.phone, password: 'wrong' }).expect(401);
    const locked = await ctx.http.post('/auth/login').send({ identifier: c.phone, password: 'Sup3rSecretPass' }).expect(429);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
  });

  let newProToken: string;
  let newProId: string;

  it('T02 — inscription d’un dépanneur indépendant et dossier complet', async () => {
    const phone = ctx.nextPhone();
    const reg = await ctx.http.post('/providers/register').send({
      accountType: 'INDEPENDENT', siret: '11122233300044', legalStatus: 'Micro-entreprise', address: '3 rue Test, 75011 Paris',
      account: { firstName: 'Nina', lastName: 'Neuve', phone, email: 'nina@test.local', password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true },
    }).expect(201);
    const v = await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200);
    newProToken = v.body.accessToken;
    newProId = reg.body.providerId;

    // Fichier refusé : type réel non autorisé (contrôle par signature, pas par extension)
    await ctx.http.post('/providers/documents').set(auth(newProToken)).field('type', 'KBIS').attach('file', Buffer.from('MZ fake exe'), 'kbis.pdf').expect(422);
    for (const type of ['ID_CARD', 'DRIVING_LICENSE', 'KBIS', 'INSURANCE_RC_PRO']) {
      await ctx.http.post('/providers/documents').set(auth(newProToken)).field('type', type).field('expiresAt', new Date(Date.now() + 200 * 86_400_000).toISOString()).attach('file', PDF, `${type}.pdf`).expect(201);
    }
    const services = (await ctx.http.get('/catalog/services').expect(200)).body as Array<{ id: string; code: string }>;
    const tire = services.find((s) => s.code === 'TIRE_CHANGE')!;
    const incomplete = await ctx.http.post('/providers/submit').set(auth(newProToken)).expect(422);
    expect(incomplete.body.details.missing).toEqual(expect.arrayContaining(['services', 'areas', 'vehicles']));
    await ctx.http.put('/providers/services').set(auth(newProToken)).send({ serviceIds: [tire.id] }).expect(200);
    // Supplément de nuit au-delà du plafond plateforme refusé
    await ctx.http.put(`/providers/tariffs/${tire.id}`).set(auth(newProToken)).send({ basePriceCents: 5000, travelFeeCents: 1000, perKmCents: 0, includedKm: 0, minimumCents: 0, nightSurchargeBps: 9000, weekendSurchargeBps: 0, priceType: 'FIXED' }).expect(422);
    await ctx.http.put(`/providers/tariffs/${tire.id}`).set(auth(newProToken)).send({ basePriceCents: 5000, travelFeeCents: 1000, perKmCents: 0, includedKm: 0, minimumCents: 0, nightSurchargeBps: 3000, weekendSurchargeBps: 0, priceType: 'FIXED' }).expect(200);
    await ctx.http.post('/providers/areas').set(auth(newProToken)).send({ name: 'Paris', centerLat: 48.86, centerLng: 2.35, radiusKm: 20 }).expect(201);
    const veh = await ctx.http.post('/providers/vehicles').set(auth(newProToken)).send({ type: 'SERVICE_VAN', plate: 'NN111NN', supportedVehicleTypes: [], equipment: ['JACK', 'TIRE_KIT'] }).expect(201);
    for (const type of ['VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE']) {
      await ctx.http.post('/providers/documents').set(auth(newProToken)).field('type', type).field('providerVehicleId', veh.body.id).attach('file', PDF, `${type}.pdf`).expect(201);
    }
    await ctx.http.patch('/providers/me').set(auth(newProToken)).send({ iban: 'FR7630006000011234567890189' }).expect(200);
    const sub = await ctx.http.post('/providers/submit').set(auth(newProToken)).expect(200);
    expect(sub.body.status).toBe('SOUMIS');
    // IBAN chiffré au repos, jamais renvoyé
    const row = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: newProId } });
    expect(row.ibanEncrypted).toMatch(/^v1\./);
    const me = await ctx.http.get('/providers/me').set(auth(newProToken)).expect(200);
    expect(me.body.ibanEncrypted).toBeUndefined();
    // Non validé : impossible de passer en ligne (REG-011)
    const off = await ctx.http.patch('/providers/availability').set(auth(newProToken)).send({ status: 'EN_LIGNE', lat: 48.86, lng: 2.35 }).expect(422);
    expect(off.body.details.blockers).toContain('PROFILE_SOUMIS');
  });

  it('T03 — inscription entreprise, collaborateurs associés et séparation des données', async () => {
    const phone = ctx.nextPhone();
    const reg = await ctx.http.post('/providers/register').send({
      accountType: 'COMPANY',
      account: { firstName: 'Bob', lastName: 'Boss', phone, email: 'bob@test.local', password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true },
      company: { legalName: 'Remorquage Test SAS', siret: '55566677700088', headOfficeAddress: '1 rue A, 69001 Lyon', legalRepresentative: 'Bob Boss', billingEmail: 'compta@test.local', billingAddress: '1 rue A, 69001 Lyon' },
    }).expect(201);
    const v = await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200);
    const boss = v.body.accessToken;
    const m = await ctx.http.post('/companies/me/members').set(auth(boss)).send({ firstName: 'Zoé', lastName: 'Zélée', phone: ctx.nextPhone(), role: 'TECHNICIAN' }).expect(201);
    const company = await ctx.http.get('/companies/me').set(auth(boss)).expect(200);
    expect(company.body.members).toHaveLength(2);
    expect(company.body.providers.map((p: { id: string }) => p.id)).toContain(m.body.profile.id);
    // Un collaborateur non autorisé par l'entreprise ne peut pas recevoir de missions (§3.3)
    const p = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: m.body.profile.id } });
    expect(p.authorizedByCompany).toBe(false);
    // Séparation : impossible de gérer le collaborateur d'une autre entreprise (REG-018)
    const tom = await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'tech@demo.local' } } });
    await ctx.http.patch(`/companies/me/members/${tom.id}`).set(auth(boss)).send({ authorized: false }).expect(404);
    // Un technicien n'a pas accès à l'espace entreprise
    await ctx.http.get('/companies/me').set(auth(tech)).expect(403);
  });

  it('T04 — validation professionnelle par l’administrateur → accès aux missions', async () => {
    const docs = await ctx.prisma.providerDocument.findMany({ where: { OR: [{ providerId: newProId }, { providerVehicle: { ownerProviderId: newProId } }] } });
    // Approbation impossible tant que les documents ne sont pas validés
    await ctx.http.post(`/admin/providers/${newProId}/decision`).set(auth(admin)).send({ action: 'approve' }).expect(422);
    for (const d of docs) await ctx.http.patch(`/admin/documents/${d.id}`).set(auth(admin)).send({ status: 'VALID' }).expect(200);
    await ctx.http.post(`/admin/providers/${newProId}/decision`).set(auth(admin)).send({ action: 'start_review' }).expect(201);
    await ctx.http.post(`/admin/providers/${newProId}/decision`).set(auth(admin)).send({ action: 'approve' }).expect(201);
    // Le support ne peut pas valider
    const support = await ctx.login('support@demo.local');
    await ctx.http.post(`/admin/providers/${newProId}/decision`).set(auth(support)).send({ action: 'suspend', reason: 'x' }).expect(403);
    const on = await ctx.http.patch('/providers/availability').set(auth(newProToken)).send({ status: 'EN_LIGNE', lat: 48.865, lng: 2.37 }).expect(200);
    expect(on.body.availability).toBe('EN_LIGNE');
    const audit = await ctx.http.get('/admin/audit-logs').query({ entityId: newProId }).set(auth(admin)).expect(200);
    expect(audit.body.items.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(['provider.approve', 'provider.start_review']));
  });

  it('T05 — document expiré : missions concernées bloquées', async () => {
    const c = await ctx.newCustomer();
    const body = { location: { lat: 48.86, lng: 2.36, address: 'Paris 11', postalCode: '75011', locationType: 'PUBLIC_ROAD', vehicleAccessible: true }, vehicleId: c.vehicleId, category: 'FLAT_TIRE', answers: { has_spare: true } };
    const before = await ctx.http.post('/requests/options').set(auth(c.token)).send(body).expect(200);
    const tireBefore = before.body.services.find((s: { service: { code: string } }) => s.service.code === 'TIRE_CHANGE');
    expect(tireBefore.available).toBe(true);
    // L'assurance RC de Nina (seule à proposer TIRE_CHANGE avec Paul) expire
    await ctx.prisma.providerDocument.updateMany({ where: { providerId: newProId, type: 'INSURANCE_RC_PRO' }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const matching = ctx.get(MatchingService);
    const svc = await ctx.prisma.service.findUniqueOrThrow({ where: { code: 'TIRE_CHANGE' } });
    const cands = await matching.eligibleCandidates({ lat: 48.86, lng: 2.36, locationType: 'PUBLIC_ROAD', service: svc, vehicle: { type: 'CITY_CAR', motorisation: 'PETROL' } }, 30);
    expect(cands.map((x) => x.provider.id)).not.toContain(newProId);
    // Tâche planifiée : document → EXPIRED, profil → EXPIRE et hors ligne
    await ctx.get(JobsService).expireDocuments();
    const p = await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: newProId } });
    expect(p.verificationStatus).toBe('EXPIRE');
    expect(p.availability).toBe('HORS_LIGNE');
  });

  // ─────────────────────────── Demande & attribution ───────────────────────────

  it('T06/T07/T08 — création de demande, localisation exploitable, candidats compatibles', async () => {
    const c = await ctx.newCustomer();
    // Localisation hors zone refusée
    await ctx.http.post('/requests/options').set(auth(c.token)).send({ location: { lat: 40.7, lng: -74, address: 'New York', locationType: 'PUBLIC_ROAD', vehicleAccessible: true }, vehicleId: c.vehicleId, category: 'BATTERY' }).expect(422);
    const photo = await ctx.http.post('/requests/photos').set(auth(c.token)).attach('file', JPEG, 'panne.jpg').expect(201);
    const opts = await ctx.http.post('/requests/options').set(auth(c.token)).send({ location: { lat: 48.8566, lng: 2.3522, address: 'Paris', postalCode: '75004', locationType: 'PUBLIC_ROAD', vehicleAccessible: true }, vehicleId: c.vehicleId, category: 'BATTERY', answers: { dashboard_lights: false, engine_cranks: false } }).expect(200);
    const battery = opts.body.services.find((s: { service: { code: string } }) => s.service.code === 'BATTERY_START');
    expect(battery).toMatchObject({ suggested: true, available: true });
    expect(battery.availableProviders).toBeGreaterThanOrEqual(2); // Paul + Tom
    expect(battery.quote.totalTtcCents).toBe(battery.quote.subtotalHtCents + battery.quote.vatCents);
    expect(battery.quote.items.map((i: { kind: string }) => i.kind)).toEqual(expect.arrayContaining(['SERVICE', 'SERVICE_FEE']));
    // Remorquage indisponible sans destination
    expect(opts.body.services.find((s: { service: { code: string } }) => s.service.code === 'TOWING').needsDestination).toBe(true);
    // Prix modifié entre affichage et confirmation → refus explicite
    const conflict = await ctx.http.post('/requests').set(auth(c.token)).send({ location: { lat: 48.8566, lng: 2.3522, address: 'Paris', postalCode: '75004', locationType: 'PUBLIC_ROAD', vehicleAccessible: true }, vehicleId: c.vehicleId, category: 'BATTERY', serviceId: battery.service.id, displayedTotalCents: battery.quote.totalTtcCents - 100 }).expect(409);
    expect(conflict.body.code).toBe('PRICE_CHANGED');
    const { requestId } = await ctx.order(c.token, c.vehicleId, 'BATTERY_START', { photoIds: [photo.body.id] });
    const detail = await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200);
    expect(detail.body).toMatchObject({ status: 'OFFERED', lat: 48.8566, lng: 2.3522 });
    expect(detail.body.reference).toMatch(/^DEP-/);
    expect(detail.body.photos).toHaveLength(1);
    expect(detail.body.quotes[0]).toMatchObject({ kind: 'INITIAL', status: 'ACCEPTED', version: 1 });
    const offer = await ctx.pendingOffer(requestId);
    expect(offer!.provider.user.email).toBe('pro@demo.local'); // le plus proche/mieux classé
    // Le pro sollicité ne voit qu'une position approximative (REG-044)
    const offers = await ctx.http.get('/providers/missions').query({ scope: 'offers' }).set(auth(pro)).expect(200);
    const view = offers.body.find((o: { requestId: string }) => o.requestId === requestId);
    expect(view.approxLocation.lat).not.toBe(48.8566);
    expect(view.estimatedPayoutCents).toBeLessThan(view.estimatedTotalCents);
    // Une seule demande active par client
    await expect(ctx.order(c.token, c.vehicleId, 'BATTERY_START')).rejects.toThrow(/ACTIVE_REQUEST_EXISTS/);
    // Annulation avant attribution : gratuite (REG-046)
    const cancel = await ctx.http.post(`/requests/${requestId}/cancel`).set(auth(c.token)).send({ reason: 'Le véhicule a redémarré' }).expect(200);
    expect(cancel.body.cancellationFeeCents).toBe(0);
    expect((await ctx.prisma.missionOffer.findFirstOrThrow({ where: { requestId } })).status).toBe('CANCELLED');
  });

  it('T10 — refus et expiration : transmission au candidat suivant', async () => {
    const c = await ctx.newCustomer();
    const { requestId } = await ctx.order(c.token, c.vehicleId, 'BATTERY_START');
    const first = await ctx.pendingOffer(requestId);
    expect(first!.provider.user.email).toBe('pro@demo.local');
    await ctx.http.post(`/providers/missions/${first!.id}/reject`).set(auth(pro)).send({ reason: 'Trop loin' }).expect(200);
    const second = await ctx.pendingOffer(requestId);
    expect(second!.provider.user.email).toBe('tech@demo.local');
    // Une proposition refusée ne peut plus être acceptée (REG-007)
    await ctx.http.post(`/providers/missions/${first!.id}/accept`).set(auth(pro)).expect(410);
    // Expiration de la seconde → plus aucun candidat → client informé (REG-009)
    await ctx.prisma.missionOffer.update({ where: { id: second!.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await ctx.get(MatchingService).expireOffers();
    await ctx.http.post(`/providers/missions/${second!.id}/accept`).set(auth(tech)).expect(410);
    const r = await ctx.prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(r.status).toBe('CANCELLED');
    expect(r.cancellationReason).toBe('NO_PROVIDER_AVAILABLE');
    const notif = await ctx.prisma.notification.findFirst({ where: { userId: c.userId, type: 'NO_PROVIDER' } });
    expect(notif).not.toBeNull();
    const events = (await ctx.http.get(`/requests/${requestId}/events`).set(auth(c.token)).expect(200)).body.map((e: { type: string }) => e.type);
    expect(events).toEqual(expect.arrayContaining(['request.created', 'search.started', 'offer.sent', 'offer.rejected', 'offer.expired', 'search.no_provider']));
  });

  it('T09 — acceptations concurrentes : une seule attribution définitive', async () => {
    const c = await ctx.newCustomer();
    const { requestId } = await ctx.order(c.token, c.vehicleId, 'BATTERY_START');
    const offer = await ctx.pendingOffer(requestId);
    const results = await Promise.all(Array.from({ length: 8 }, () => ctx.http.post(`/providers/missions/${offer!.id}/accept`).set(auth(pro))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status !== 200).every((r) => [409, 410].includes(r.status))).toBe(true);
    expect(await ctx.prisma.intervention.count({ where: { requestId } })).toBe(1);
    const p = await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'pro@demo.local' } } });
    expect(p.availability).toBe('OCCUPE');
    // Un pro occupé n'est plus candidat
    const c2 = await ctx.newCustomer();
    const second = await ctx.order(c2.token, c2.vehicleId, 'BATTERY_START');
    expect((await ctx.pendingOffer(second.requestId))!.provider.user.email).toBe('tech@demo.local');
    await ctx.http.post(`/requests/${second.requestId}/cancel`).set(auth(c2.token)).send({ reason: 'test' }).expect(200);
    // Annulation après départ : frais annoncés et acceptation explicite requise (REG-047/033)
    await ctx.http.post(`/interventions/${requestId}/departure`).set(auth(pro)).expect(200);
    const refused = await ctx.http.post(`/requests/${requestId}/cancel`).set(auth(c.token)).send({ reason: 'Plus besoin' }).expect(409);
    expect(refused.body.details.feeCents).toBeGreaterThan(0);
    const ok = await ctx.http.post(`/requests/${requestId}/cancel`).set(auth(c.token)).send({ reason: 'Plus besoin', acceptFee: true }).expect(200);
    expect(ok.body.cancellationFeeCents).toBe(refused.body.details.feeCents);
    expect((await ctx.prisma.providerProfile.findUniqueOrThrow({ where: { id: p.id } })).availability).toBe('EN_LIGNE');
    // Paiement des frais d'annulation : pas de commission automatique (REG-032)
    const co = await ctx.http.post('/payments/checkout').set(auth(c.token)).send({ requestId }).expect(200);
    expect(co.body.amountCents).toBe(ok.body.cancellationFeeCents);
    await ctx.http.post(`/payments/${co.body.paymentId}/dev-simulate`).set(auth(c.token)).send({ outcome: 'succeeded' }).expect(200);
    expect(await ctx.prisma.commission.count({ where: { requestId } })).toBe(0);
  });

  // ─────────────────────────── Parcours E complet (devis, paiement, commission, remboursement, avis) ───────────────────────────

  describe('Parcours E — intervention avec nouveau devis', () => {
    let c: Awaited<ReturnType<Ctx['newCustomer']>>;
    let requestId: string;
    let initialTotal: number;

    beforeAll(async () => {
      c = await ctx.newCustomer();
      const o = await ctx.order(c.token, c.vehicleId, 'BATTERY_START');
      requestId = o.requestId;
      const offer = await ctx.pendingOffer(requestId);
      await ctx.http.post(`/providers/missions/${offer!.id}/accept`).set(auth(pro)).expect(200);
      initialTotal = (await ctx.prisma.quote.findFirstOrThrow({ where: { requestId, status: 'ACCEPTED' } })).totalTtcCents;
      // Devis ferme du pro ≤ prix maximum confirmé par le client
      expect(initialTotal).toBeLessThanOrEqual(o.quote.totalTtcCents);
    });

    it('T11 — suivi GPS : position actualisée, diffusée et historisée', async () => {
      await ctx.http.post(`/interventions/${requestId}/departure`).set(auth(pro)).expect(200);
      const t = await ctx.http.post(`/interventions/${requestId}/location`).set(auth(pro)).send({ lat: 48.86, lng: 2.354, heading: 180 }).expect(200);
      expect(t.body).toMatchObject({ accepted: true });
      expect(t.body.etaSeconds).toBeGreaterThan(0);
      // Fréquence limitée (batterie/réseau)
      expect((await ctx.http.post(`/interventions/${requestId}/location`).set(auth(pro)).send({ lat: 48.859, lng: 2.353 }).expect(200)).body.accepted).toBe(false);
      const d = await ctx.http.get(`/requests/${requestId}`).set(auth(c.token)).expect(200);
      expect(d.body.tracking).toMatchObject({ lat: 48.86, lng: 2.354 });
      expect(d.body.provider).toMatchObject({ firstName: 'Paul' });
      expect(await ctx.prisma.locationPing.count({ where: { requestId } })).toBe(1);
      // Un autre pro ne peut pas publier de position sur cette mission
      await ctx.http.post(`/interventions/${requestId}/location`).set(auth(tech)).send({ lat: 48.86, lng: 2.35 }).expect(404);
      // Messagerie associée à la demande
      await ctx.http.post(`/requests/${requestId}/messages`).set(auth(c.token)).send({ presetCode: 'WAITING_ENTRANCE' }).expect(201);
      const msgs = await ctx.http.get(`/requests/${requestId}/messages`).set(auth(pro)).expect(200);
      expect(msgs.body[0].body).toBe('Je vous attends à l’entrée.');
      const contact = await ctx.http.get(`/requests/${requestId}/contact`).set(auth(c.token)).expect(200);
      expect(contact.body.phone).toBe('+33600000004');
    });

    it('T12 — nouveau devis : accord client obligatoire', async () => {
      await ctx.http.post(`/interventions/${requestId}/arrival`).set(auth(pro)).expect(200);
      await ctx.http.post(`/interventions/${requestId}/diagnosis`).set(auth(pro)).send({ note: 'Batterie HS' }).expect(200);
      // Justification obligatoire
      await ctx.http.post(`/interventions/${requestId}/quotes`).set(auth(pro)).send({ reason: '', items: [{ kind: 'PARTS', label: 'Batterie', quantity: 1, unitPriceCents: 5000 }] }).expect(400);
      const q = await ctx.http.post(`/interventions/${requestId}/quotes`).set(auth(pro)).send({ reason: 'Batterie hors d’usage, remplacement nécessaire', items: [{ kind: 'PARTS', label: 'Batterie 70Ah', quantity: 1, unitPriceCents: 5000 }] }).expect(201);
      expect(q.body.totalTtcCents).toBe(initialTotal + 6000);
      expect(q.body.items.filter((i: { isAdditional: boolean }) => i.isAdditional)).toHaveLength(1);
      // Impossible de démarrer tant que le client n'a pas répondu
      await ctx.http.post(`/interventions/${requestId}/start`).set(auth(pro)).send({}).expect(409);
      // Le pro ne peut pas approuver à la place du client
      await ctx.http.post(`/quotes/${q.body.id}/approve`).set(auth(pro)).expect(404);
      expect((await ctx.prisma.notification.findFirst({ where: { userId: c.userId, type: 'QUOTE_PROPOSED' } }))).not.toBeNull();
    });

    it('T13 — refus du devis : aucun supplément non autorisé', async () => {
      const q = await ctx.prisma.quote.findFirstOrThrow({ where: { requestId, status: 'PROPOSED' } });
      await ctx.http.post(`/quotes/${q.id}/reject`).set(auth(c.token)).expect(200);
      await ctx.http.post(`/quotes/${q.id}/approve`).set(auth(c.token)).expect(409); // plus en attente
      const r = await ctx.prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
      expect(r.status).toBe('DIAGNOSIS');
      const start = await ctx.http.post(`/interventions/${requestId}/start`).set(auth(pro)).send({ note: 'Prestation initiale' }).expect(200);
      expect(start.body.authorizedTotalCents).toBe(initialTotal);
    });

    let paymentId: string;

    it('T14 — fin de mission : intervention clôturée, paiement demandé', async () => {
      const done = await ctx.http.post(`/interventions/${requestId}/complete`).set(auth(pro)).send({ note: 'Véhicule redémarré' }).expect(200);
      expect(done.body).toMatchObject({ status: 'PAYMENT_PENDING', amountCents: initialTotal });
      paymentId = done.body.paymentId;
      const p = await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'pro@demo.local' } } });
      expect(p.availability).toBe('EN_LIGNE');
    });

    it('T15 — paiement confirmé uniquement par notification serveur vérifiée', async () => {
      const co = await ctx.http.post('/payments/checkout').set(auth(c.token)).send({ requestId }).expect(200);
      expect(co.body).toMatchObject({ paymentId, amountCents: initialTotal, gateway: 'fake' });
      // Idempotence de l'initialisation (REG-038)
      const co2 = await ctx.http.post('/payments/checkout').set(auth(c.token)).send({ requestId }).expect(200);
      expect(co2.body.clientSecret).toBe(co.body.clientSecret);
      // Le retour de l'application ne suffit pas : statut inchangé
      expect((await ctx.prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe('PAYMENT_PENDING');
      // Webhook à signature invalide rejeté (REG-037)
      const pay = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
      const forged = JSON.stringify({ id: 'evt_forged', type: 'payment.succeeded', gatewayPaymentId: pay.gatewayPaymentId });
      await ctx.http.post('/payments/webhook').set('content-type', 'application/json').set('x-fake-signature', 'deadbeef').send(forged).expect(400);
      expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('REQUIRES_PAYMENT');
      // Webhook valide, rejoué deux fois → traité une seule fois
      const body = JSON.stringify({ id: 'evt_ok_1', type: 'payment.succeeded', gatewayPaymentId: pay.gatewayPaymentId, feeCents: 150 });
      const sig = FakeGateway.sign('dev-webhook-secret', body);
      await ctx.http.post('/payments/webhook').set('content-type', 'application/json').set('x-fake-signature', sig).send(body).expect(200);
      const dup = await ctx.http.post('/payments/webhook').set('content-type', 'application/json').set('x-fake-signature', sig).send(body).expect(200);
      expect(dup.body.duplicate).toBe(true);
      const r = await ctx.prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
      expect(r.status).toBe('PAID');
      expect(await ctx.prisma.commission.count({ where: { requestId } })).toBe(1);
      expect(await ctx.prisma.payout.count({ where: { paymentId } })).toBe(1);
      // Factures générées et téléchargeables
      const inv = await ctx.http.get('/invoices').query({ requestId }).set(auth(c.token)).expect(200);
      expect(inv.body.map((i: { kind: string }) => i.kind)).not.toContain('COMMISSION'); // la facture de commission est réservée au pro
      expect(inv.body.length).toBeGreaterThanOrEqual(1);
      const pdf = await ctx.http.get(`/invoices/${inv.body[0].id}/pdf`).set(auth(c.token)).buffer(true).parse((res, cb) => { const ch: Buffer[] = []; res.on('data', (d: Buffer) => ch.push(d)); res.on('end', () => cb(null, Buffer.concat(ch))); }).expect(200);
      expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
      expect(inv.body[0].number).toMatch(/^F-\d{4}-\d{6}$/);
      const proInv = await ctx.http.get('/invoices').query({ requestId }).set(auth(pro)).expect(200);
      expect(proInv.body.map((i: { kind: string }) => i.kind)).toContain('COMMISSION');
    });

    it('T16/T17 — commission exacte et reversement correct', async () => {
      const pay = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { quote: { include: { items: true } }, commission: true, payouts: true } });
      const providerHt = pay.quote!.items.filter((i) => !i.platformFee).reduce((s, i) => s + i.totalHtCents, 0);
      const providerTtc = pay.quote!.items.filter((i) => !i.platformFee).reduce((s, i) => s + i.totalHtCents + Math.round((i.totalHtCents * i.vatRateBps) / 10_000), 0);
      const expectedCommission = Math.round((providerHt * 1500) / 10_000);
      expect(pay.commission).toMatchObject({ baseCents: providerHt, rateBps: 1500, amountCents: expectedCommission });
      const expectedPayout = providerTtc - expectedCommission - Math.round(expectedCommission * 0.2);
      expect(pay.payouts[0].amountCents).toBe(expectedPayout);
      // Conservation : encaissé = reversé + prélevé plateforme
      expect(pay.payouts[0].amountCents + pay.applicationFeeCents).toBe(pay.amountCents);
      expect(pay.gatewayFeeCents).toBe(150); // frais du prestataire identifiés séparément (REG-031)
      // Le taux est figé : une nouvelle règle ne change pas l'historique (REG-030)
      await ctx.http.post('/admin/commission-rules').set(auth(admin)).send({ scope: 'DEFAULT', rateBps: 2000, fixedCents: 0, effectiveFrom: new Date(Date.now() + 1000).toISOString() }).expect(201);
      expect((await ctx.prisma.commission.findUniqueOrThrow({ where: { paymentId } })).rateBps).toBe(1500);
      // Rétroactivité interdite
      await ctx.http.post('/admin/commission-rules').set(auth(admin)).send({ scope: 'DEFAULT', rateBps: 100, fixedCents: 0, effectiveFrom: '2025-01-01T00:00:00Z' }).expect(422);
      const earnings = await ctx.http.get('/providers/earnings').set(auth(pro)).expect(200);
      expect(earnings.body.commissionHtCents).toBeGreaterThanOrEqual(expectedCommission);
    });

    it('T18 — remboursement partiel : régularisation financière correcte', async () => {
      const support = await ctx.login('support@demo.local');
      await ctx.http.post(`/admin/payments/${paymentId}/refunds`).set(auth(support)).send({ amountCents: 100, reason: 'x' }).expect(403);
      // Admin sans second facteur sur la session → refusé
      const adminNoMfaToken = await (async () => {
        const res = await ctx.http.post('/auth/refresh').send({ refreshToken: (await ctx.http.post('/auth/login').send({ identifier: 'admin@demo.local', password: 'Demo-Password-2026', mfaCode: authenticator.generate(DEV_ADMIN_TOTP_SECRET) })).body.refreshToken });
        return res.body.accessToken as string;
      })();
      expect((await ctx.http.post(`/admin/payments/${paymentId}/refunds`).set(auth(adminNoMfaToken)).send({ amountCents: 100, reason: 'Geste commercial' }).expect(403)).body.code).toBe('MFA_REQUIRED');
      const before = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { commission: true, payouts: true } });
      const half = Math.floor(before.amountCents / 2);
      await ctx.http.post(`/admin/payments/${paymentId}/refunds`).set(auth(admin)).send({ amountCents: before.amountCents + 1, reason: 'trop' }).expect(422);
      await ctx.http.post(`/admin/payments/${paymentId}/refunds`).set(auth(admin)).send({ amountCents: half, reason: 'Retard important' }).expect(201);
      const after = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { commission: true, payouts: true, refunds: true } });
      expect(after.status).toBe('PARTIALLY_REFUNDED');
      expect(after.refundedCents).toBe(half);
      expect(after.commission!.reversedCents).toBe(Math.round((before.commission!.amountCents * half) / before.amountCents));
      expect(after.commission!.status).toBe('PARTIALLY_REVERSED');
      const reversal = after.payouts.find((p) => p.amountCents < 0)!;
      expect(reversal.amountCents).toBe(-Math.round((before.payouts[0].amountCents * half) / before.amountCents));
      expect(await ctx.prisma.invoice.count({ where: { requestId, kind: 'CREDIT_NOTE' } })).toBe(1);
      const recon = await ctx.http.get('/admin/reconciliation').set(auth(admin)).expect(200);
      expect(recon.body.anomalies).toHaveLength(0);
    });

    it('T19 — une seule évaluation par intervention réalisée', async () => {
      const review = { punctuality: 5, professionalism: 4, quality: 5, communication: 4, comment: 'Rapide et efficace' };
      await ctx.http.post(`/requests/${requestId}/review`).set(auth(c.token)).send({ ...review, quality: 6 }).expect(400);
      await ctx.http.post(`/requests/${requestId}/review`).set(auth(pro)).send(review).expect(404); // pas le client
      await ctx.http.post(`/requests/${requestId}/review`).set(auth(c.token)).send(review).expect(201);
      await ctx.http.post(`/requests/${requestId}/review`).set(auth(c.token)).send(review).expect(409);
      const p = await ctx.prisma.providerProfile.findFirstOrThrow({ where: { user: { email: 'pro@demo.local' } } });
      expect(p.ratingCount).toBe(1);
      expect(p.ratingAvg).toBeCloseTo(4.5);
      // Intervention non réalisée : non évaluable
      const other = await ctx.newCustomer();
      const o = await ctx.order(other.token, other.vehicleId, 'BATTERY_START');
      await ctx.http.post(`/requests/${o.requestId}/review`).set(auth(other.token)).send(review).expect(422);
      await ctx.http.post(`/requests/${o.requestId}/cancel`).set(auth(other.token)).send({ reason: 'test' }).expect(200);
    });

    it('T20 — administration : historique complet consultable', async () => {
      const d = await ctx.http.get(`/admin/requests/${requestId}`).set(auth(admin)).expect(200);
      const types = d.body.events.map((e: { type: string }) => e.type);
      expect(types).toEqual(expect.arrayContaining([
        'request.created', 'search.started', 'offer.sent', 'offer.accepted', 'provider.departed', 'provider.arrived', 'diagnosis.started',
        'quote.proposed', 'quote.rejected', 'work.started', 'work.completed', 'payment.requested', 'payment.confirmed', 'payment.refunded',
      ]));
      expect(d.body.quotes.map((q: { status: string }) => q.status)).toEqual(expect.arrayContaining(['ACCEPTED', 'REJECTED']));
      const dash = await ctx.http.get('/admin/dashboard').set(auth(admin)).expect(200);
      expect(dash.body.requests).toBeGreaterThan(0);
      expect(dash.body.paymentsCents).toBeGreaterThan(0);
      // Le client n'accède pas au back-office
      await ctx.http.get('/admin/dashboard').set(auth(c.token)).expect(403);
      // Un autre client ne voit pas la demande
      const intruder = await ctx.newCustomer();
      await ctx.http.get(`/requests/${requestId}`).set(auth(intruder.token)).expect(404);
    });
  });

  // ─────────────────────────── Parcours B : remorquage ───────────────────────────

  it('Parcours B — remorquage avec destination, équipement adapté et preuve de livraison', async () => {
    const c = await ctx.newCustomer({ type: 'SUV', brand: 'Peugeot', model: '3008', motorisation: 'DIESEL', plate: 'KL-789-MN' });
    const destination = { type: 'GARAGE', lat: 48.8925, lng: 2.2369, address: 'Garage Central, 92400 Courbevoie' };
    const { requestId } = await ctx.order(c.token, c.vehicleId, 'TOWING', { category: 'ENGINE', destination, answers: { can_drive: false } });
    const r = await ctx.prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(r.routeDistanceMeters).toBeGreaterThan(5000);
    const offer = await ctx.pendingOffer(requestId);
    expect(offer!.provider.user.email).toBe('tech@demo.local'); // seul à disposer d'un plateau + certificat
    await ctx.http.post(`/providers/missions/${offer!.id}/accept`).set(auth(tech)).expect(200);
    for (const step of ['departure', 'arrival']) await ctx.http.post(`/interventions/${requestId}/${step}`).set(auth(tech)).expect(200);
    await ctx.http.post(`/interventions/${requestId}/diagnosis`).set(auth(tech)).send({ note: 'Transport compatible' }).expect(200);
    const proof = await ctx.http.post('/interventions/proof-photos').set(auth(tech)).attach('file', JPEG, 'chargement.jpg').expect(201);
    await ctx.http.post(`/interventions/${requestId}/start`).set(auth(tech)).send({ pickup: { photoIds: [proof.body.id], address: 'Paris 4e' } }).expect(200);
    await ctx.http.post(`/interventions/${requestId}/complete`).set(auth(tech)).send({}).expect(422); // preuve de livraison requise
    const done = await ctx.http.post(`/interventions/${requestId}/complete`).set(auth(tech)).send({ delivery: { photoIds: [proof.body.id], lat: destination.lat, lng: destination.lng, address: destination.address } }).expect(200);
    await ctx.http.post(`/interventions/${requestId}/confirm`).set(auth(c.token)).expect(200);
    const co = await ctx.http.post('/payments/checkout').set(auth(c.token)).send({ requestId }).expect(200);
    expect(co.body.amountCents).toBe(done.body.amountCents);
    await ctx.http.post(`/payments/${co.body.paymentId}/dev-simulate`).set(auth(c.token)).send({ outcome: 'succeeded' }).expect(200);
    const pay = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: co.body.paymentId }, include: { payouts: true } });
    expect(pay.payouts[0].companyId).not.toBeNull(); // reversement à l'entreprise
    // Le responsable d'entreprise voit l'intervention de son équipe, le revenu associé
    const boss = await ctx.login('patron@demo.local');
    const list = await ctx.http.get('/companies/me/interventions').set(auth(boss)).expect(200);
    expect(list.body.map((x: { id: string }) => x.id)).toContain(requestId);
    const rev = await ctx.http.get('/companies/me/revenue').set(auth(boss)).expect(200);
    expect(rev.body.payoutsPaidCents).toBeGreaterThan(0);
  });

  it('Situation dangereuse : intervention suspendue jusqu’à levée par le support (REG-049)', async () => {
    const c = await ctx.newCustomer();
    const { requestId } = await ctx.order(c.token, c.vehicleId, 'BATTERY_START');
    const offer = await ctx.pendingOffer(requestId);
    const token = offer!.provider.user.email === 'pro@demo.local' ? pro : tech;
    await ctx.http.post(`/providers/missions/${offer!.id}/accept`).set(auth(token)).expect(200);
    for (const s of ['departure', 'arrival', 'diagnosis']) await ctx.http.post(`/interventions/${requestId}/${s}`).set(auth(token)).send({}).expect(200);
    const inc = await ctx.http.post(`/interventions/${requestId}/incidents`).set(auth(token)).send({ type: 'DANGEROUS_SITUATION', note: 'Bande d’arrêt d’urgence sans protection' }).expect(201);
    expect((await ctx.http.post(`/interventions/${requestId}/start`).set(auth(token)).send({}).expect(409)).body.code).toBe('SAFETY_HOLD');
    await ctx.http.patch(`/admin/tickets/${inc.body.ticketId}`).set(auth(admin)).send({ status: 'RESOLU', decision: 'Zone sécurisée par les forces de l’ordre' }).expect(200);
    await ctx.http.post(`/interventions/${requestId}/start`).set(auth(token)).send({}).expect(200);
  });

  it('Suppression de compte RGPD : pseudonymisation', async () => {
    const c = await ctx.newCustomer();
    await ctx.http.delete('/auth/account').set(auth(c.token)).expect(200);
    const u = await ctx.prisma.user.findUniqueOrThrow({ where: { id: c.userId } });
    expect(u.deletedAt).not.toBeNull();
    expect(u.email).toBeNull();
    expect(u.lastName).toBe('supprimé');
  });
});
