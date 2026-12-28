/**
 * Crée (ou réinitialise) un compte d'administration en production.
 *
 *   npx ts-node prisma/create-admin.ts --email vous@domaine.com --phone +33612345678 --first Prénom --last Nom [--role SUPPORT]
 *
 * Affiche un mot de passe aléatoire et la clé de double authentification (TOTP) à saisir dans une application
 * d'authentification sur téléphone (Google Authenticator, Microsoft Authenticator : « saisir une clé manuellement »).
 * Relancer la commande avec le même e-mail réinitialise le mot de passe et la clé.
 */
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { authenticator } from 'otplib';

function arg(name: string, required = true): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  const v = i > -1 ? process.argv[i + 1] : undefined;
  if (required && !v) {
    console.error(`Paramètre manquant : --${name}\nUsage : create-admin --email … --phone +33… --first … --last … [--role ADMIN|SUPPORT]`);
    process.exit(1);
  }
  return v;
}

async function main() {
  const email = arg('email')!.toLowerCase().trim();
  const phone = arg('phone')!.replace(/[\s.-]/g, '');
  if (!/^\+\d{8,15}$/.test(phone)) throw new Error('Téléphone au format international attendu, ex. +33612345678');
  const role = (arg('role', false) ?? 'ADMIN').toUpperCase() as Role;
  if (!['ADMIN', 'SUPPORT'].includes(role)) throw new Error('--role doit valoir ADMIN ou SUPPORT');

  const { CryptoService } = await import('../src/common/crypto/crypto.service');
  const { AppConfig } = await import('../src/config/app-config');
  const crypto = new CryptoService(new AppConfig());
  const prisma = new PrismaClient();

  const password = randomBytes(12).toString('base64url');
  const secret = authenticator.generateSecret();
  const now = new Date();
  const data = {
    phone, firstName: arg('first')!, lastName: arg('last')!, roles: [role], passwordHash: await bcrypt.hash(password, 12),
    phoneVerifiedAt: now, emailVerifiedAt: now, termsAcceptedAt: now, privacyAcceptedAt: now, mfaEnabled: true, mfaSecret: crypto.encrypt(secret),
    failedLogins: 0, lockedUntil: null, deletedAt: null,
  };
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) await prisma.user.update({ where: { id: existing.id }, data });
  else await prisma.user.create({ data: { ...data, email } });
  await prisma.$disconnect();

  console.log(`
${existing ? 'Compte réinitialisé' : 'Compte créé'} (${role})
  Identifiant      : ${email}
  Mot de passe     : ${password}
  Clé 2FA (TOTP)   : ${secret}
  Lien otpauth     : ${authenticator.keyuri(email, 'Towzly', secret)}

Ajoutez la clé dans une application d'authentification sur votre téléphone (« Saisir une clé de configuration »),
puis connectez-vous sur /connexion. Notez ces informations dans un gestionnaire de mots de passe : elles ne seront plus affichées.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
