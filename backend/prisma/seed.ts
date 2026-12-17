import { PrismaClient } from '@prisma/client';
import { DEMO_PASSWORD, DEV_ADMIN_TOTP_SECRET, seedCatalog, seedDemo } from './seed-data';

async function main() {
  const prisma = new PrismaClient();
  await seedCatalog(prisma);
  if (process.env.NODE_ENV !== 'production') {
    await seedDemo(prisma, process.env.STORAGE_DIR ?? './storage');
    console.log(`
Comptes de démonstration (mot de passe : ${DEMO_PASSWORD})
  Admin     : admin@demo.local    (TOTP secret dev : ${DEV_ADMIN_TOTP_SECRET})
  Support   : support@demo.local
  Client    : client@demo.local
  Dépanneur : pro@demo.local      (indépendant, Paris)
  Entreprise: patron@demo.local   (responsable) / tech@demo.local (collaborateur, plateau)`);
  }
  await prisma.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
