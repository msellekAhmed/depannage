import { PrismaClient } from '@prisma/client';
import { DEMO_PASSWORD, DEV_ADMIN_TOTP_SECRET, seedCatalog, seedDemo } from './seed-data';

/**
 * Démo : les dépanneurs de démonstration couvrent toute la France métropolitaine, pour pouvoir tester
 * la carte depuis n'importe où (leurs zones réelles restent Paris / Île-de-France).
 */
async function seedDemoNationalZones(prisma: PrismaClient) {
  const name = 'France métropolitaine (zone de démonstration)';
  const pro = await prisma.providerProfile.findFirst({ where: { user: { email: 'pro@demo.local' } } });
  if (pro && !(await prisma.serviceArea.findFirst({ where: { providerId: pro.id, name } }))) {
    await prisma.serviceArea.create({ data: { providerId: pro.id, name, centerLat: 46.6, centerLng: 2.45, radiusKm: 1000 } });
  }
  const company = await prisma.company.findUnique({ where: { siret: '98765432100019' } });
  if (company && !(await prisma.serviceArea.findFirst({ where: { companyId: company.id, name } }))) {
    await prisma.serviceArea.create({ data: { companyId: company.id, name, centerLat: 46.6, centerLng: 2.45, radiusKm: 1000, allowsHighway: true } });
  }
}

async function main() {
  const prisma = new PrismaClient();
  await seedCatalog(prisma, { overwrite: process.env.NODE_ENV !== 'production' });
  if (process.env.NODE_ENV !== 'production') {
    await seedDemo(prisma, process.env.STORAGE_DIR ?? './storage');
    await seedDemoNationalZones(prisma);
    console.log(`
Comptes de démonstration (mot de passe : ${DEMO_PASSWORD})
  Admin     : admin@demo.local    (TOTP secret dev : ${DEV_ADMIN_TOTP_SECRET})
  Support   : support@demo.local
  Client    : client@demo.local
  Dépanneur : pro@demo.local      (indépendant, Paris — zone de démo : toute la France)
  Entreprise: patron@demo.local   (responsable) / tech@demo.local (collaborateur, plateau)`);
  }
  await prisma.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
