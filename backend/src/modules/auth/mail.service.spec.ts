import { MailService } from './mail.service';

describe('MailService', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  it('masque l’adresse', () => {
    expect(MailService.mask('ahmed.test@gmail.com')).toBe('a***@gmail.com');
  });

  it('met le code en valeur et échappe le HTML', () => {
    const html = MailService.html('Votre code Towzly est 042917\n<b>x</b>');
    expect(html).toContain('042917</strong>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('Brevo par défaut dès qu’une clé est présente, expéditeur déduit du site', () => {
    process.env.BREVO_API_KEY = 'k';
    process.env.PUBLIC_WEB_URL = 'https://www.towzly.com';
    delete process.env.MAIL_PROVIDER;
    delete process.env.MAIL_FROM;
    const m = new MailService();
    expect(m.provider).toBe('brevo');
    expect(m.from).toBe('no-reply@towzly.com');
    delete process.env.BREVO_API_KEY;
    expect(new MailService().provider).toBe('console');
  });

  it('appelle l’API e-mail de Brevo et signale un échec', async () => {
    process.env.MAIL_PROVIDER = 'brevo';
    process.env.BREVO_API_KEY = 'cle-test';
    process.env.MAIL_FROM = 'bonjour@towzly.com';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    const m = new MailService();
    m.onModuleInit();
    await m.send('client@exemple.fr', 'Sujet', 'Votre code Towzly est 123456');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe('cle-test');
    expect(JSON.parse(init.body as string)).toMatchObject({ sender: { email: 'bonjour@towzly.com', name: 'Towzly' }, to: [{ email: 'client@exemple.fr' }], subject: 'Sujet' });
    fetchMock.mockResolvedValue(new Response('sender not valid', { status: 400 }));
    await expect(m.send('client@exemple.fr', 'Sujet', 'x')).rejects.toMatchObject({ response: { code: 'EMAIL_FAILED' } });
  });

  it('refuse un fournisseur inconnu ou Brevo sans clé', () => {
    process.env.MAIL_PROVIDER = 'pigeon';
    expect(() => new MailService().onModuleInit()).toThrow('MAIL_PROVIDER inconnu');
    process.env.MAIL_PROVIDER = 'brevo';
    delete process.env.BREVO_API_KEY;
    expect(() => new MailService().onModuleInit()).toThrow('BREVO_API_KEY');
  });
});
