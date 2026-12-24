-- Position en direct des dépanneurs : origine de la position, réception des demandes autour de soi
CREATE TYPE "LocationSource" AS ENUM ('GPS', 'AREA');

ALTER TABLE "provider_profiles"
  ADD COLUMN "locationSource" "LocationSource",
  ADD COLUMN "liveLocationEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "liveRadiusKm" INTEGER NOT NULL DEFAULT 30;

-- Positions existantes : origine inconnue, considérées comme approximatives jusqu'au prochain point GPS
UPDATE "provider_profiles" SET "locationSource" = 'AREA' WHERE "currentLat" IS NOT NULL;
