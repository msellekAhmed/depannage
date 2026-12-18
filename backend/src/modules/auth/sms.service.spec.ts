import { SmsService } from './sms.service';

describe('SmsService', () => {
  const env = { ...process.env };
  let calls: { url: string; init: RequestInit }[];
  beforeEach(() => {
    calls = [];
    global.fetch = jest.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 201 });
    }) as unknown as typeof fetch;
  });
  afterEach(() => { process.env = { ...env }; });

  it('Brevo : numéro sans +, expéditeur limité à 11 caractères', async () => {
    Object.assign(process.env, { SMS_PROVIDER: 'brevo', BREVO_API_KEY: 'k', SMS_SENDER: 'DepannageExpress' });
    const sms = new SmsService();
    sms.onModuleInit();
    await sms.send('+212612345678', 'Code 123456');
    expect(calls[0].url).toBe('https://api.brevo.com/v3/transactionalSMS/sms');
    expect((calls[0].init.headers as Record<string, string>)['api-key']).toBe('k');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ sender: 'DepannageEx', recipient: '212612345678', content: 'Code 123456', type: 'transactional' });
  });

  it('Twilio : authentification Basic et formulaire', async () => {
    Object.assign(process.env, { SMS_PROVIDER: 'twilio', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM: 'Depannage' });
    const sms = new SmsService();
    sms.onModuleInit();
    await sms.send('+33612345678', 'Code');
    expect(calls[0].url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('AC1:t').toString('base64')}`);
    expect(String(calls[0].init.body)).toBe('To=%2B33612345678&Body=Code&From=Depannage');
  });

  it('erreur du fournisseur → SMS_FAILED', async () => {
    Object.assign(process.env, { SMS_PROVIDER: 'brevo', BREVO_API_KEY: 'k' });
    global.fetch = jest.fn(async () => new Response('bad', { status: 400 })) as unknown as typeof fetch;
    await expect(new SmsService().send('+33612345678', 'x')).rejects.toMatchObject({ response: { code: 'SMS_FAILED' } });
  });

  it('configuration incomplète refusée au démarrage', () => {
    Object.assign(process.env, { SMS_PROVIDER: 'twilio' });
    delete process.env.TWILIO_ACCOUNT_SID;
    expect(() => new SmsService().onModuleInit()).toThrow(/TWILIO/);
  });
});
