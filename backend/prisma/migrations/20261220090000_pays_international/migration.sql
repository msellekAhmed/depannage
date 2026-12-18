-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "countryCode" VARCHAR(2) NOT NULL DEFAULT 'FR';

-- AlterTable
ALTER TABLE "provider_profiles" ADD COLUMN     "countryCode" VARCHAR(2) DEFAULT 'FR';

-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "countryCode" VARCHAR(2) NOT NULL DEFAULT 'FR',
ADD COLUMN     "currency" VARCHAR(3) NOT NULL DEFAULT 'EUR';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "countryCode" VARCHAR(2) NOT NULL DEFAULT 'FR';

-- CreateTable
CREATE TABLE "countries" (
    "code" VARCHAR(2) NOT NULL,
    "name" TEXT NOT NULL,
    "phonePrefix" TEXT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "priceFactor" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "highwayRegulated" BOOLEAN NOT NULL DEFAULT false,
    "businessIdLabel" TEXT NOT NULL DEFAULT 'Numéro d’entreprise',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "countries_pkey" PRIMARY KEY ("code")
);

-- Pays proposés au lancement (Europe + Afrique du Nord). Facteur de prix indicatif : barème France
-- (euros) × facteur = montants en devise locale ; à ajuster dans le back-office (Paramètres › Pays).
INSERT INTO "countries" ("code", "name", "phonePrefix", "currency", "priceFactor", "highwayRegulated", "businessIdLabel", "active", "sortOrder", "updatedAt") VALUES
  ('FR', 'France', '+33', 'EUR', 1, true, 'SIRET', true, 1, now()),
  ('BE', 'Belgique', '+32', 'EUR', 1.05, false, 'Numéro d’entreprise (BCE)', true, 10, now()),
  ('LU', 'Luxembourg', '+352', 'EUR', 1.2, false, 'Numéro RCS', true, 11, now()),
  ('CH', 'Suisse', '+41', 'CHF', 1.4, false, 'Numéro IDE', true, 12, now()),
  ('MC', 'Monaco', '+377', 'EUR', 1.2, false, 'Numéro RCI', true, 13, now()),
  ('DE', 'Allemagne', '+49', 'EUR', 1.05, false, 'Handelsregisternummer', true, 20, now()),
  ('NL', 'Pays-Bas', '+31', 'EUR', 1.05, false, 'Numéro KvK', true, 21, now()),
  ('AT', 'Autriche', '+43', 'EUR', 1.05, false, 'Firmenbuchnummer', true, 22, now()),
  ('ES', 'Espagne', '+34', 'EUR', 0.85, false, 'NIF / CIF', true, 23, now()),
  ('PT', 'Portugal', '+351', 'EUR', 0.75, false, 'NIF / NIPC', true, 24, now()),
  ('IT', 'Italie', '+39', 'EUR', 0.9, false, 'Partita IVA', true, 25, now()),
  ('IE', 'Irlande', '+353', 'EUR', 1.1, false, 'CRO number', true, 26, now()),
  ('GB', 'Royaume-Uni', '+44', 'GBP', 0.95, false, 'Company number', true, 27, now()),
  ('PL', 'Pologne', '+48', 'PLN', 2.6, false, 'NIP', true, 28, now()),
  ('MA', 'Maroc', '+212', 'MAD', 4, false, 'ICE', true, 40, now()),
  ('DZ', 'Algérie', '+213', 'DZD', 60, false, 'Numéro RC / NIF', true, 41, now()),
  ('TN', 'Tunisie', '+216', 'TND', 1.2, false, 'Matricule fiscal', true, 42, now())
ON CONFLICT ("code") DO NOTHING;
