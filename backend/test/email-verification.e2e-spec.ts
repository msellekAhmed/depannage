import { Ctx } from './helpers';

/** Vérification des comptes par e-mail (canal par défaut) : le code est envoyé par e-mail, rattaché au téléphone. */
describe('Vérification par e-mail', () => {
  const ctx = new Ctx();
  beforeAll(() => ctx.init());
  afterAll(() => ctx.close());

  const PASSWORD = 'Sup3rSecretPass';
  const register = (phone: string, email: string) =>
    ctx.http.post('/auth/register').send({ firstName: 'Emma', lastName: 'Mail', phone, email, password: PASSWORD, acceptTerms: true, acceptPrivacy: true });

  it('inscription : code envoyé par e-mail, adresse masquée, e-mail vérifié après le code', async () => {
    const phone = ctx.nextPhone();
    const email = `emma${phone.slice(-6)}@exemple.fr`;
    const reg = await register(phone, email).expect(201);
    expect(reg.body).toMatchObject({ otpSent: true, channel: 'email', sentTo: 'e***@exemple.fr' });
    expect(reg.body.devCode).toMatch(/^\d{6}$/);
    const ok = await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: ok.body.user.id } });
    expect(user.emailVerifiedAt).toBeTruthy();
    expect(user.phoneVerifiedAt).toBeNull();
    // Le compte vérifié peut se connecter avec son e-mail ou son téléphone
    await ctx.http.post('/auth/login').send({ identifier: email.toUpperCase(), password: PASSWORD }).expect(200);
    await ctx.http.post('/auth/login').send({ identifier: phone, password: PASSWORD }).expect(200);
  });

  it('connexion d’un compte non vérifié : nouveau code par e-mail et téléphone renvoyé pour le saisir', async () => {
    const phone = ctx.nextPhone();
    const email = `nv${phone.slice(-6)}@exemple.fr`;
    await register(phone, email).expect(201);
    const res = await ctx.http.post('/auth/login').send({ identifier: email, password: PASSWORD }).expect(403);
    expect(res.body.code).toBe('PHONE_NOT_VERIFIED');
    expect(res.body.message).toContain('par e-mail');
    expect(res.body.details).toMatchObject({ phone: `+33${phone.slice(1)}`, channel: 'email', sentTo: 'n***@exemple.fr' });
    // Mauvais mot de passe : aucune information
    const bad = await ctx.http.post('/auth/login').send({ identifier: email, password: 'Faux-mot-2passe' }).expect(401);
    expect(bad.body.details).toBeUndefined();
    const ok = await ctx.http.post('/auth/verify-phone').send({ phone: res.body.details.phone, code: res.body.details.devCode }).expect(200);
    expect(ok.body.accessToken).toBeTruthy();
  });

  it('renvoi du code : réponse identique que le compte existe ou non', async () => {
    const phone = ctx.nextPhone();
    await register(phone, `rs${phone.slice(-6)}@exemple.fr`).expect(201);
    const again = await ctx.http.post('/auth/send-otp').send({ phone }).expect(200);
    expect(again.body).toMatchObject({ otpSent: true, channel: 'email' });
    const unknown = await ctx.http.post('/auth/send-otp').send({ phone: ctx.nextPhone() }).expect(200);
    expect(unknown.body).toEqual({ otpSent: true, channel: 'email' });
  });

  it('commande sans compte : e-mail obligatoire, déjà utilisé refusé, enregistré et vérifié', async () => {
    const phone = ctx.nextPhone();
    const base = { firstName: 'Ivan', lastName: 'Vité', phone, acceptTerms: true, acceptPrivacy: true };
    expect((await ctx.http.post('/auth/guest/start').send(base).expect(422)).body.code).toBe('EMAIL_REQUIRED');
    await ctx.http.post('/auth/guest/start').send({ ...base, email: 'pas-une-adresse' }).expect(400);
    expect((await ctx.http.post('/auth/guest/start').send({ ...base, email: 'patron@demo.local' }).expect(409)).body.code).toBe('ACCOUNT_EXISTS');
    const email = `ivan${phone.slice(-6)}@exemple.fr`;
    const s = await ctx.http.post('/auth/guest/start').send({ ...base, email }).expect(201);
    expect(s.body).toMatchObject({ channel: 'email', sentTo: 'i***@exemple.fr' });
    const v = await ctx.http.post('/auth/guest/verify').send({ phone, code: s.body.devCode }).expect(200);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: v.body.user.id } });
    expect(user).toMatchObject({ isGuest: true, email });
    expect(user.emailVerifiedAt).toBeTruthy();
  });

  it('mot de passe oublié avec l’adresse e-mail, sans révéler si le compte existe', async () => {
    const phone = ctx.nextPhone();
    const email = `mdp${phone.slice(-6)}@exemple.fr`;
    const reg = await register(phone, email).expect(201);
    await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200);
    const unknown = await ctx.http.post('/auth/forgot-password').send({ phone: 'inconnu@exemple.fr' }).expect(200);
    expect(unknown.body).toEqual({ otpSent: true, channel: 'email' });
    const f = await ctx.http.post('/auth/forgot-password').send({ phone: email }).expect(200);
    expect(f.body.devCode).toMatch(/^\d{6}$/);
    await ctx.http.post('/auth/reset-password').send({ phone: email, code: '000000' === f.body.devCode ? '111111' : '000000', newPassword: 'Nouveau-Pass-2027' }).expect(400);
    await ctx.http.post('/auth/reset-password').send({ phone: email, code: f.body.devCode, newPassword: 'Nouveau-Pass-2027' }).expect(200);
    await ctx.http.post('/auth/login').send({ identifier: email, password: 'Nouveau-Pass-2027' }).expect(200);
    // Aussi avec le téléphone
    const f2 = await ctx.http.post('/auth/forgot-password').send({ phone }).expect(200);
    await ctx.http.post('/auth/reset-password').send({ phone, code: f2.body.devCode, newPassword: 'Encore-Pass-2028' }).expect(200);
    await ctx.http.post('/auth/reset-password').send({ phone: 'inconnu@exemple.fr', code: '123456', newPassword: 'Encore-Pass-2028' }).expect(400);
  });

  it('inscription professionnelle : code envoyé par e-mail', async () => {
    const phone = ctx.nextPhone();
    const res = await ctx.http.post('/providers/register').send({
      accountType: 'INDEPENDENT', siret: '12345678901234',
      account: { firstName: 'Pro', lastName: 'Mail', phone, email: `pro${phone.slice(-6)}@exemple.fr`, password: PASSWORD, acceptTerms: true, acceptPrivacy: true },
    }).expect(201);
    expect(res.body).toMatchObject({ otpSent: true, channel: 'email', sentTo: 'p***@exemple.fr' });
  });

  it('équipe : l’e-mail du collaborateur est obligatoire pour lui envoyer l’invitation', async () => {
    const boss = await ctx.login('patron@demo.local');
    const phone = ctx.nextPhone();
    const missing = await ctx.http.post('/companies/me/members').set('Authorization', `Bearer ${boss}`).send({ firstName: 'Sam', lastName: 'Sansmail', phone, role: 'TECHNICIAN' }).expect(422);
    expect(missing.body.code).toBe('EMAIL_REQUIRED');
    await ctx.http.post('/companies/me/members').set('Authorization', `Bearer ${boss}`).send({ firstName: 'Sam', lastName: 'Avecmail', phone, email: `sam${phone.slice(-6)}@exemple.fr`, role: 'TECHNICIAN' }).expect(201);
  });
});
