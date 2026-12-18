import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { authenticator } from 'otplib';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { buildOpenApi, configureApp } from '../src/bootstrap';
import { RedisService } from '../src/common/redis/redis.service';
import { DEMO_PASSWORD, DEV_ADMIN_TOTP_SECRET, seedCatalog, seedDemo } from '../prisma/seed-data';

export const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]), Buffer.alloc(200, 1), Buffer.from([0xff, 0xd9])]);
export const PARIS = { lat: 48.8566, lng: 2.3522 };

export class Ctx {
  app: INestApplication;
  prisma: PrismaClient;
  private phoneSeq = 0;

  async init() {
    this.prisma = new PrismaClient();
    // Base propre à chaque fichier de test
    await this.prisma.$executeRawUnsafe(`DO $$ DECLARE r RECORD; BEGIN FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('_prisma_migrations','spatial_ref_sys')) LOOP EXECUTE 'TRUNCATE TABLE ' || quote_ident(r.tablename) || ' CASCADE'; END LOOP; END $$;`);
    await seedCatalog(this.prisma);
    await seedDemo(this.prisma, process.env.STORAGE_DIR!);
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    this.app = mod.createNestApplication();
    configureApp(this.app);
    await this.app.init();
    await this.app.get(RedisService).client.flushdb();
    buildOpenApi(this.app); // l'OpenAPI doit se générer sans erreur
    return this;
  }

  async close() {
    await this.app.close();
    await this.prisma.$disconnect();
  }

  get http() {
    return request(this.app.getHttpServer());
  }

  get<T>(type: new (...a: never[]) => T): T {
    return this.app.get(type as never);
  }

  nextPhone() {
    return `07${String(Date.now() % 1e6).padStart(6, '0')}${String(++this.phoneSeq).padStart(2, '0')}`;
  }

  async login(identifier: string, mfa = false): Promise<string> {
    const res = await this.http.post('/auth/login').send({ identifier, password: DEMO_PASSWORD, ...(mfa ? { mfaCode: authenticator.generate(DEV_ADMIN_TOTP_SECRET) } : {}) }).expect(200);
    return res.body.accessToken;
  }

  /** Crée un client vérifié avec un véhicule ; retourne jeton et véhicule. */
  async newCustomer(vehicle: Record<string, unknown> = { type: 'CITY_CAR', brand: 'Peugeot', model: '208', motorisation: 'PETROL', plate: 'GH-456-IJ' }) {
    const phone = this.nextPhone();
    const reg = await this.http.post('/auth/register').send({ firstName: 'Test', lastName: 'Client', phone, email: `c${phone}@test.local`, password: 'Sup3rSecretPass', acceptTerms: true, acceptPrivacy: true }).expect(201);
    const ver = await this.http.post('/auth/verify-phone').send({ phone, code: reg.body.devCode }).expect(200);
    const token = ver.body.accessToken as string;
    const v = await this.http.post('/customers/vehicles').set(auth(token)).send(vehicle).expect(201);
    return { token, vehicleId: v.body.id as string, userId: ver.body.user.id as string, phone };
  }

  /** Parcours de commande complet côté client : options → confirmation. */
  async order(token: string, vehicleId: string, serviceCode: string, extra: Record<string, unknown> = {}) {
    const location = { ...PARIS, address: '1 place de l’Hôtel de Ville, 75004 Paris', city: 'Paris', postalCode: '75004', locationType: 'PUBLIC_ROAD', vehicleAccessible: true, ...((extra.location as object) ?? {}) };
    const base = { location, vehicleId, category: extra.category ?? 'BATTERY', answers: { dashboard_lights: false, engine_cranks: false }, ...(extra.destination ? { destination: extra.destination } : {}) };
    const opts = await this.http.post('/requests/options').set(auth(token)).send(base).expect(200);
    const opt = opts.body.services.find((s: { service: { code: string } }) => s.service.code === serviceCode);
    if (!opt?.available) throw new Error(`Prestation ${serviceCode} indisponible : ${JSON.stringify(opt)}`);
    const res = await this.http.post('/requests').set(auth(token)).send({ ...base, serviceId: opt.service.id, displayedEstimateMaxCents: opt.estimate?.maxCents, description: 'Test', photoIds: extra.photoIds });
    if (res.status !== 201) throw new Error(`Création échouée : ${JSON.stringify(res.body)}`);
    return { requestId: res.body.id as string, estimate: opt.estimate as { minCents: number; maxCents: number; recommendedCents: number; regulated: boolean }, option: opt };
  }

  async pendingOffer(requestId: string) {
    return this.prisma.missionOffer.findFirst({ where: { requestId, status: 'PENDING' }, include: { provider: { include: { user: true } } } });
  }
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });
