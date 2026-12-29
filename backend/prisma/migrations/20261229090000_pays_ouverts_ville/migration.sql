-- Pays pleinement ouverts (sans avertissement à l'inscription) et ville de l'utilisateur
ALTER TABLE "countries" ADD COLUMN "launched" BOOLEAN NOT NULL DEFAULT false;
UPDATE "countries" SET "launched" = true WHERE "code" IN ('FR', 'MA');

ALTER TABLE "users" ADD COLUMN "city" VARCHAR(120);
