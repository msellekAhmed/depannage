import { DocumentType, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

/** Catalogue initial (CLI-003 étape 5) — entièrement paramétrable ensuite dans le back-office. */
export const SERVICES = [
  { code: 'BATTERY_START', name: 'Démarrage batterie', categories: ['BATTERY', 'NO_START'], requiredEquipment: ['JUMP_STARTER'], incompatibleMotorisations: ['ELECTRIC'], defaultPriceType: 'FIXED', sortOrder: 1, ref: [6500, 2000, 0, 0] },
  { code: 'BATTERY_REPLACE', name: 'Remplacement batterie', categories: ['BATTERY'], requiredEquipment: ['BATTERY_STOCK'], incompatibleMotorisations: ['ELECTRIC'], defaultPriceType: 'ESTIMATE', sortOrder: 2, ref: [16000, 2000, 0, 0] },
  { code: 'TIRE_CHANGE', name: 'Changement de roue', categories: ['FLAT_TIRE'], requiredEquipment: ['JACK'], sortOrder: 3, defaultPriceType: 'FIXED', ref: [6000, 2000, 0, 0] },
  { code: 'TIRE_ASSISTANCE', name: 'Assistance pneumatique', categories: ['FLAT_TIRE'], requiredEquipment: ['TIRE_KIT'], sortOrder: 4, defaultPriceType: 'FIXED', ref: [5500, 2000, 0, 0] },
  { code: 'TOWING', name: 'Remorquage', categories: ['ENGINE', 'ACCIDENT', 'NO_START', 'WRONG_FUEL', 'OTHER'], requiresDestination: true, requiredEquipment: ['FLATBED'], requiredDocuments: ['PROFESSIONAL_CERTIFICATE'], sortOrder: 5, defaultPriceType: 'FIXED', ref: [9000, 3000, 250, 15], regulatedPriceCents: 14_950 },
  { code: 'FUEL_DELIVERY', name: 'Assistance carburant', categories: ['OUT_OF_FUEL', 'WRONG_FUEL'], requiredEquipment: ['FUEL_CAN'], incompatibleMotorisations: ['ELECTRIC'], sortOrder: 6, defaultPriceType: 'FIXED', ref: [5000, 2000, 0, 0] },
  { code: 'LOCKOUT', name: 'Ouverture de véhicule', categories: ['KEYS_LOCKED'], requiredEquipment: ['LOCKOUT_KIT'], sortOrder: 7, defaultPriceType: 'FIXED', ref: [8000, 2000, 0, 0] },
  { code: 'DIAGNOSTIC', name: 'Diagnostic sur place', categories: ['ENGINE', 'NO_START', 'BATTERY', 'OTHER'], requiredEquipment: ['DIAGNOSTIC_TOOL'], sortOrder: 8, defaultPriceType: 'ESTIMATE', ref: [5900, 2000, 0, 0] },
] as const;

export const DEV_ADMIN_TOTP_SECRET = 'KVKFKRCPNZQUYMLXOVYDSQKJKZDTSRLD';
export const DEMO_PASSWORD = 'Demo-Password-2026';

/** Pays desservis (identiques à la migration 20261220090000_pays_international). */
export const COUNTRIES = [
  { code: 'FR', name: 'France', phonePrefix: '+33', currency: 'EUR', priceFactor: 1, highwayRegulated: true, businessIdLabel: 'SIRET', sortOrder: 1, launched: true },
  { code: 'BE', name: 'Belgique', phonePrefix: '+32', currency: 'EUR', priceFactor: 1.05, highwayRegulated: false, businessIdLabel: 'Numéro d’entreprise (BCE)', sortOrder: 10 },
  { code: 'LU', name: 'Luxembourg', phonePrefix: '+352', currency: 'EUR', priceFactor: 1.2, highwayRegulated: false, businessIdLabel: 'Numéro RCS', sortOrder: 11 },
  { code: 'CH', name: 'Suisse', phonePrefix: '+41', currency: 'CHF', priceFactor: 1.4, highwayRegulated: false, businessIdLabel: 'Numéro IDE', sortOrder: 12 },
  { code: 'MC', name: 'Monaco', phonePrefix: '+377', currency: 'EUR', priceFactor: 1.2, highwayRegulated: false, businessIdLabel: 'Numéro RCI', sortOrder: 13 },
  { code: 'DE', name: 'Allemagne', phonePrefix: '+49', currency: 'EUR', priceFactor: 1.05, highwayRegulated: false, businessIdLabel: 'Handelsregisternummer', sortOrder: 20 },
  { code: 'NL', name: 'Pays-Bas', phonePrefix: '+31', currency: 'EUR', priceFactor: 1.05, highwayRegulated: false, businessIdLabel: 'Numéro KvK', sortOrder: 21 },
  { code: 'AT', name: 'Autriche', phonePrefix: '+43', currency: 'EUR', priceFactor: 1.05, highwayRegulated: false, businessIdLabel: 'Firmenbuchnummer', sortOrder: 22 },
  { code: 'ES', name: 'Espagne', phonePrefix: '+34', currency: 'EUR', priceFactor: 0.85, highwayRegulated: false, businessIdLabel: 'NIF / CIF', sortOrder: 23 },
  { code: 'PT', name: 'Portugal', phonePrefix: '+351', currency: 'EUR', priceFactor: 0.75, highwayRegulated: false, businessIdLabel: 'NIF / NIPC', sortOrder: 24 },
  { code: 'IT', name: 'Italie', phonePrefix: '+39', currency: 'EUR', priceFactor: 0.9, highwayRegulated: false, businessIdLabel: 'Partita IVA', sortOrder: 25 },
  { code: 'IE', name: 'Irlande', phonePrefix: '+353', currency: 'EUR', priceFactor: 1.1, highwayRegulated: false, businessIdLabel: 'CRO number', sortOrder: 26 },
  { code: 'GB', name: 'Royaume-Uni', phonePrefix: '+44', currency: 'GBP', priceFactor: 0.95, highwayRegulated: false, businessIdLabel: 'Company number', sortOrder: 27 },
  { code: 'PL', name: 'Pologne', phonePrefix: '+48', currency: 'PLN', priceFactor: 2.6, highwayRegulated: false, businessIdLabel: 'NIP', sortOrder: 28 },
  { code: 'MA', name: 'Maroc', phonePrefix: '+212', currency: 'MAD', priceFactor: 4, highwayRegulated: false, businessIdLabel: 'ICE', sortOrder: 40, launched: true },
  { code: 'DZ', name: 'Algérie', phonePrefix: '+213', currency: 'DZD', priceFactor: 60, highwayRegulated: false, businessIdLabel: 'Numéro RC / NIF', sortOrder: 41 },
  { code: 'TN', name: 'Tunisie', phonePrefix: '+216', currency: 'TND', priceFactor: 1.2, highwayRegulated: false, businessIdLabel: 'Matricule fiscal', sortOrder: 42 },
];

/**
 * Catalogue de départ. `overwrite: false` (production) : ne crée que ce qui manque, sans écraser les
 * prestations et prix modifiés dans le back-office.
 */
export async function seedCatalog(prisma: PrismaClient, { overwrite = true } = {}) {
  for (const c of COUNTRIES) await prisma.country.upsert({ where: { code: c.code }, create: c, update: {} });
  for (const s of SERVICES) {
    if (!overwrite && (await prisma.service.findUnique({ where: { code: s.code } }))) continue;
    const data = {
      code: s.code, name: s.name, categories: [...s.categories] as never, requiresDestination: 'requiresDestination' in s ? s.requiresDestination : false,
      requiredEquipment: [...s.requiredEquipment] as never, requiredDocuments: ('requiredDocuments' in s ? [...s.requiredDocuments] : []) as never,
      compatibleVehicleTypes: [] as never, incompatibleMotorisations: ('incompatibleMotorisations' in s ? [...s.incompatibleMotorisations] : []) as never,
      defaultPriceType: s.defaultPriceType as never, vatRateBps: 2000, active: true, sortOrder: s.sortOrder,
    };
    const svc = await prisma.service.upsert({ where: { code: s.code }, create: data, update: data });
    const existing = await prisma.pricingRule.findFirst({ where: { serviceId: svc.id, zoneId: null } });
    const rule = {
      serviceId: svc.id, refBasePriceCents: s.ref[0], refTravelFeeCents: s.ref[1], refPerKmCents: s.ref[2], refIncludedKm: s.ref[3],
      maxTotalCents: 60_000, maxNightSurchargeBps: 5000, maxWeekendSurchargeBps: 2500,
      // Exemple : tarif réglementé des dépannages sur autoroute (montant à mettre à jour selon l'arrêté en vigueur)
      regulatedPriceCents: 'regulatedPriceCents' in s ? s.regulatedPriceCents : null,
      regulatedLocationTypes: ('regulatedPriceCents' in s ? ['HIGHWAY'] : []) as never,
      effectiveFrom: new Date('2026-01-01T00:00:00Z'), active: true,
    };
    if (existing) await prisma.pricingRule.update({ where: { id: existing.id }, data: rule });
    else await prisma.pricingRule.create({ data: rule });
  }
}

async function dummyFile(prisma: PrismaClient, ownerId: string, storageDir: string) {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  const key = `provider_document/seed/${ownerId}-${Math.random().toString(36).slice(2)}.pdf`;
  await fs.mkdir(path.join(storageDir, path.dirname(key)), { recursive: true });
  await fs.writeFile(path.join(storageDir, key), pdf);
  return prisma.storedFile.create({ data: { ownerId, purpose: 'PROVIDER_DOCUMENT', storageKey: key, mimeType: 'application/pdf', sizeBytes: pdf.length, sha256: createHash('sha256').update(pdf).digest('hex') } });
}

export async function addValidDocs(prisma: PrismaClient, ownerId: string, target: { providerId?: string; companyId?: string; providerVehicleId?: string }, types: DocumentType[], storageDir: string, expiresAt = new Date(Date.now() + 365 * 86_400_000)) {
  for (const type of types) {
    const f = await dummyFile(prisma, ownerId, storageDir);
    await prisma.providerDocument.create({ data: { ...target, type, fileId: f.id, status: 'VALID', expiresAt, reviewedAt: new Date() } });
  }
}

/** Comptes de démonstration (développement uniquement). */
export async function seedDemo(prisma: PrismaClient, storageDir: string) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const now = new Date();
  const base = { passwordHash: hash, phoneVerifiedAt: now, emailVerifiedAt: now, termsAcceptedAt: now, privacyAcceptedAt: now };
  const { CryptoService } = await import('../src/common/crypto/crypto.service');
  const { AppConfig } = await import('../src/config/app-config');
  const crypto = new CryptoService(new AppConfig());

  await prisma.user.upsert({ where: { phone: '+33600000001' }, update: {}, create: { ...base, phone: '+33600000001', email: 'admin@demo.local', firstName: 'Alice', lastName: 'Admin', roles: ['ADMIN'], mfaEnabled: true, mfaSecret: crypto.encrypt(DEV_ADMIN_TOTP_SECRET) } });
  await prisma.user.upsert({ where: { phone: '+33600000002' }, update: {}, create: { ...base, phone: '+33600000002', email: 'support@demo.local', firstName: 'Sam', lastName: 'Support', roles: ['SUPPORT'] } });
  const customer = await prisma.user.upsert({ where: { phone: '+33600000003' }, update: {}, create: { ...base, phone: '+33600000003', email: 'client@demo.local', firstName: 'Claire', lastName: 'Client', roles: ['CUSTOMER'], customerProfile: { create: {} } } });
  if (!(await prisma.vehicle.findFirst({ where: { ownerId: customer.id } }))) {
    await prisma.vehicle.create({ data: { ownerId: customer.id, type: 'CITY_CAR', brand: 'Renault', model: 'Clio V', plate: 'AB123CD', motorisation: 'PETROL', year: 2021, gearbox: 'MANUAL' } });
  }

  const services = await prisma.service.findMany();
  const sid = (code: string) => services.find((s) => s.code === code)!.id;

  // Dépanneur indépendant validé, en ligne à Paris
  const proUser = await prisma.user.upsert({ where: { phone: '+33600000004' }, update: {}, create: { ...base, phone: '+33600000004', email: 'pro@demo.local', firstName: 'Paul', lastName: 'Dépanneur', roles: ['PROVIDER'] } });
  let pro = await prisma.providerProfile.findUnique({ where: { userId: proUser.id } });
  if (!pro) {
    pro = await prisma.providerProfile.create({ data: { userId: proUser.id, kind: 'INDEPENDENT', siret: '12345678900011', legalStatus: 'EI', address: '10 rue de Paris, 75010 Paris', verificationStatus: 'APPROUVE', approvedAt: now } });
    const v = await prisma.providerVehicle.create({ data: { ownerProviderId: pro.id, type: 'SERVICE_VAN', plate: 'PR001AA', brand: 'Renault', model: 'Master', supportedVehicleTypes: [], equipment: ['JUMP_STARTER', 'JACK', 'TIRE_KIT', 'FUEL_CAN', 'LOCKOUT_KIT', 'DIAGNOSTIC_TOOL', 'BATTERY_STOCK'] } });
    await prisma.providerProfile.update({ where: { id: pro.id }, data: { activeVehicleId: v.id, availability: 'EN_LIGNE', currentLat: 48.8727, currentLng: 2.3567, lastLocationAt: now } });
    await addValidDocs(prisma, proUser.id, { providerId: pro.id }, ['ID_CARD', 'DRIVING_LICENSE', 'KBIS', 'INSURANCE_RC_PRO'], storageDir);
    await addValidDocs(prisma, proUser.id, { providerVehicleId: v.id }, ['VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE'], storageDir);
    for (const code of ['BATTERY_START', 'BATTERY_REPLACE', 'TIRE_CHANGE', 'TIRE_ASSISTANCE', 'FUEL_DELIVERY', 'LOCKOUT', 'DIAGNOSTIC']) {
      await prisma.providerService.create({ data: { providerId: pro.id, serviceId: sid(code) } });
    }
    await prisma.serviceArea.create({ data: { providerId: pro.id, name: 'Paris et petite couronne', centerLat: 48.8566, centerLng: 2.3522, radiusKm: 25 } });
  }

  // Entreprise de remorquage avec un collaborateur et un plateau
  if (!(await prisma.company.findUnique({ where: { siret: '98765432100019' } }))) {
    const owner = await prisma.user.create({ data: { ...base, phone: '+33600000005', email: 'patron@demo.local', firstName: 'Eric', lastName: 'Entreprise', roles: ['COMPANY_ADMIN'] } });
    const tech = await prisma.user.create({ data: { ...base, phone: '+33600000006', email: 'tech@demo.local', firstName: 'Tom', lastName: 'Technicien', roles: ['PROVIDER'] } });
    const company = await prisma.company.create({
      data: {
        legalName: 'Rapido Dépannage SARL', tradeName: 'Rapido Dépannage', siret: '98765432100019', headOfficeAddress: '5 avenue du Garage, 93200 Saint-Denis',
        legalRepresentative: 'Eric Entreprise', billingEmail: 'compta@demo.local', billingAddress: '5 avenue du Garage, 93200 Saint-Denis', verificationStatus: 'APPROUVE', approvedAt: now,
        members: { create: [{ userId: owner.id, role: 'OWNER' }, { userId: tech.id, role: 'TECHNICIAN' }] },
      },
    });
    const truck = await prisma.providerVehicle.create({ data: { companyId: company.id, type: 'FLATBED_TRUCK', plate: 'DX100ZZ', brand: 'Iveco', model: 'Daily plateau', maxTowWeightKg: 3500, supportedVehicleTypes: ['CITY_CAR', 'SEDAN', 'SUV', 'UTILITY', 'ELECTRIC', 'MOTORCYCLE'], equipment: ['FLATBED', 'WHEEL_LIFT', 'JUMP_STARTER', 'JACK'] } });
    // Second véhicule libre : utilisable par le responsable (« J'interviens aussi ») ou un nouveau collaborateur
    await prisma.providerVehicle.create({ data: { companyId: company.id, type: 'SERVICE_VAN', plate: 'DX200ZZ', brand: 'Renault', model: 'Kangoo assistance', supportedVehicleTypes: [], equipment: ['JUMP_STARTER', 'BATTERY_STOCK', 'TIRE_KIT', 'JACK', 'FUEL_CAN'] } });
    const techProfile = await prisma.providerProfile.create({ data: { userId: tech.id, kind: 'COMPANY_MEMBER', companyId: company.id, authorizedByCompany: true, verificationStatus: 'APPROUVE', approvedAt: now, activeVehicleId: truck.id, availability: 'EN_LIGNE', currentLat: 48.9362, currentLng: 2.3574, lastLocationAt: now } });
    await addValidDocs(prisma, owner.id, { companyId: company.id }, ['KBIS', 'INSURANCE_RC_PRO', 'PROFESSIONAL_CERTIFICATE', 'HIGHWAY_APPROVAL'], storageDir);
    await addValidDocs(prisma, tech.id, { providerId: techProfile.id }, ['ID_CARD', 'DRIVING_LICENSE'], storageDir);
    await addValidDocs(prisma, owner.id, { providerVehicleId: truck.id }, ['VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE'], storageDir);
    for (const code of ['TOWING', 'BATTERY_START']) {
      await prisma.providerService.create({ data: { providerId: techProfile.id, serviceId: sid(code) } });
    }
    await prisma.serviceArea.create({ data: { companyId: company.id, name: 'Île-de-France nord', centerLat: 48.93, centerLng: 2.36, radiusKm: 40, allowsHighway: true } });
  }
}
