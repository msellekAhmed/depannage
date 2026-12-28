import { Ctx } from './helpers';

/** Le SMS reste disponible : VERIFICATION_CHANNEL=sms. */
describe('Vérification par SMS (option)', () => {
  const previous = process.env.VERIFICATION_CHANNEL;
  process.env.VERIFICATION_CHANNEL = 'sms';
  const ctx = new Ctx();
  beforeAll(() => ctx.init());
  afterAll(async () => {
    await ctx.close();
    if (previous === undefined) delete process.env.VERIFICATION_CHANNEL;
    else process.env.VERIFICATION_CHANNEL = previous;
  });

  it('inscription et invité : code par SMS, téléphone vérifié, e-mail facultatif pour l’invité', async () => {
    const phone = ctx.nextPhone();
    const reg = await ctx.http.post('/auth/register').send({ firstName: 'Sam', lastName: 'Sms', phone, email: `sms${phone.slice(-6)}@exemple.fr`, password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true }).expect(201);
    expect(reg.body).toMatchObject({ channel: 'sms', sentTo: `+33${phone.slice(1, 3)}*****${phone.slice(-2)}` });
    const ok = await ctx.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: ok.body.user.id } });
    expect(user.phoneVerifiedAt).toBeTruthy();
    expect(user.emailVerifiedAt).toBeNull();

    const g = ctx.nextPhone();
    const s = await ctx.http.post('/auth/guest/start').send({ firstName: 'Gus', lastName: 'Sms', phone: g, acceptTerms: true, acceptPrivacy: true }).expect(201);
    expect(s.body.channel).toBe('sms');
    await ctx.http.post('/auth/guest/verify').send({ phone: g, code: s.body.devCode }).expect(200);
  });
});
