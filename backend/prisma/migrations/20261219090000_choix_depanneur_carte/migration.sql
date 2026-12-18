-- Choix du dépanneur par le client sur la carte
ALTER TABLE "service_requests" ADD COLUMN "clientSelection" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "service_requests" ADD COLUMN "selectedProviderId" UUID;
