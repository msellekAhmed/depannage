-- Vérification des comptes par e-mail (le SMS reste disponible : VERIFICATION_CHANNEL=sms)
ALTER TABLE "users" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);

-- Les comptes déjà vérifiés (téléphone) le restent : leur adresse est considérée comme confirmée
UPDATE "users" SET "emailVerifiedAt" = "phoneVerifiedAt" WHERE "email" IS NOT NULL AND "phoneVerifiedAt" IS NOT NULL;
