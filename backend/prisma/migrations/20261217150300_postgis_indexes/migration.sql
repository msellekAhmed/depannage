-- Index géographiques fonctionnels (PostGIS) utilisés par le moteur d'attribution
CREATE INDEX IF NOT EXISTS provider_profiles_current_geo_idx
  ON provider_profiles USING GIST ((ST_SetSRID(ST_MakePoint("currentLng", "currentLat"), 4326)::geography))
  WHERE "currentLat" IS NOT NULL AND "currentLng" IS NOT NULL;

CREATE INDEX IF NOT EXISTS service_areas_center_geo_idx
  ON service_areas USING GIST ((ST_SetSRID(ST_MakePoint("centerLng", "centerLat"), 4326)::geography));

CREATE INDEX IF NOT EXISTS service_requests_geo_idx
  ON service_requests USING GIST ((ST_SetSRID(ST_MakePoint("lng", "lat"), 4326)::geography));

-- Garantie base de données : au plus UNE proposition en attente par demande (attribution séquentielle)
CREATE UNIQUE INDEX IF NOT EXISTS mission_offers_one_pending_per_request
  ON mission_offers ("requestId") WHERE status = 'PENDING';

-- Garanties d'intégrité métier
ALTER TABLE reviews ADD CONSTRAINT reviews_scores_range CHECK (
  punctuality BETWEEN 1 AND 5 AND professionalism BETWEEN 1 AND 5 AND quality BETWEEN 1 AND 5 AND communication BETWEEN 1 AND 5);
ALTER TABLE payments ADD CONSTRAINT payments_amount_positive CHECK ("amountCents" > 0);
ALTER TABLE quotes ADD CONSTRAINT quotes_totals_consistent CHECK ("totalTtcCents" = "subtotalHtCents" + "vatCents");
