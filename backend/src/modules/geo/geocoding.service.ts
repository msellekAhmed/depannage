import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import { RedisService } from '../../common/redis/redis.service';

export interface Address {
  label: string;
  city?: string;
  postalCode?: string;
  lat: number;
  lng: number;
}

/** Géocodage direct / inverse (Google, Mapbox, ou Nominatim/OSM par défaut en développement). Résultats mis en cache. */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger('Geocoding');
  constructor(private cfg: AppConfig, private redis: RedisService) {}

  async reverse(lat: number, lng: number): Promise<Address | null> {
    const key = `geo:rev:${lat.toFixed(5)},${lng.toFixed(5)}`;
    const cached = await this.redis.getJson<Address>(key);
    if (cached) return cached;
    let out: Address | null = null;
    try {
      if (this.cfg.googleMapsKey) {
        const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=fr&key=${this.cfg.googleMapsKey}`, { signal: AbortSignal.timeout(4000) });
        const j = (await r.json()) as { results: Array<{ formatted_address: string; address_components: Array<{ long_name: string; types: string[] }> }> };
        const first = j.results?.[0];
        if (first) {
          const comp = (t: string) => first.address_components.find((c) => c.types.includes(t))?.long_name;
          out = { label: first.formatted_address, city: comp('locality'), postalCode: comp('postal_code'), lat, lng };
        }
      } else if (this.cfg.mapboxToken) {
        const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?language=fr&access_token=${this.cfg.mapboxToken}`, { signal: AbortSignal.timeout(4000) });
        const j = (await r.json()) as { features: Array<{ place_name: string; context?: Array<{ id: string; text: string }> }> };
        const f = j.features?.[0];
        if (f) out = { label: f.place_name, city: f.context?.find((c) => c.id.startsWith('place'))?.text, postalCode: f.context?.find((c) => c.id.startsWith('postcode'))?.text, lat, lng };
      } else {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=fr`, { headers: { 'user-agent': 'depannage-marketplace/1.0' }, signal: AbortSignal.timeout(4000) });
        const j = (await r.json()) as { display_name?: string; address?: { city?: string; town?: string; village?: string; postcode?: string } };
        if (j.display_name) out = { label: j.display_name, city: j.address?.city ?? j.address?.town ?? j.address?.village, postalCode: j.address?.postcode, lat, lng };
      }
    } catch (e) {
      this.logger.warn(`Géocodage inverse indisponible : ${(e as Error).message}`);
    }
    if (out) await this.redis.setJson(key, out, 86_400);
    return out;
  }

  async search(q: string): Promise<Address[]> {
    try {
      if (this.cfg.googleMapsKey) {
        const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&region=fr&language=fr&key=${this.cfg.googleMapsKey}`, { signal: AbortSignal.timeout(4000) });
        const j = (await r.json()) as { results: Array<{ formatted_address: string; geometry: { location: { lat: number; lng: number } } }> };
        return (j.results ?? []).slice(0, 5).map((x) => ({ label: x.formatted_address, lat: x.geometry.location.lat, lng: x.geometry.location.lng }));
      }
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=fr&limit=5&q=${encodeURIComponent(q)}`, { headers: { 'user-agent': 'depannage-marketplace/1.0' }, signal: AbortSignal.timeout(4000) });
      const j = (await r.json()) as Array<{ display_name: string; lat: string; lon: string }>;
      return j.map((x) => ({ label: x.display_name, lat: Number(x.lat), lng: Number(x.lon) }));
    } catch {
      return [];
    }
  }
}
