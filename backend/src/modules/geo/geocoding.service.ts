import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import { RedisService } from '../../common/redis/redis.service';
import { AdminArea, searchAdminAreas } from '../../domain/fr-admin';
import { COUNTRY_BBOX, countryMatches } from '../../domain/country-bbox';

export interface Address {
  label: string;
  /** Ligne principale (rue ou lieu) et ligne secondaire (code postal, ville, pays) pour l'affichage */
  main?: string;
  secondary?: string;
  city?: string;
  postalCode?: string;
  countryCode?: string;
  /** address | street | city | postcode | poi | region | department */
  kind?: string;
  lat: number;
  lng: number;
  /** Régions et départements : rayon couvrant le territoire (suggestion pour une zone d'intervention) */
  radiusKm?: number;
}

export interface SearchOptions {
  country?: string;
  near?: { lat: number; lng: number };
  limit?: number;
}

const GEOPF = process.env.GEOCODER_FR_URL ?? 'https://data.geopf.fr/geocodage';
const PHOTON = process.env.GEOCODER_PHOTON_URL ?? 'https://photon.komoot.io';
const UA = { 'user-agent': 'depannage-express/1.0' };

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; housenumber?: string; street?: string; postcode?: string; city?: string; town?: string; village?: string; locality?: string; district?: string; county?: string; state?: string; country?: string; countrycode?: string; type?: string; osm_key?: string; osm_value?: string; extent?: [number, number, number, number] };
}
interface GeopfFeature {
  geometry: { coordinates: [number, number] };
  properties: { label: string; name?: string; postcode?: string; city?: string; context?: string; type?: string };
}

/** Libellé lisible d'un résultat Photon (OpenStreetMap) : « 12 rue X » / « 75004 Paris, France ». */
export function fromPhoton(f: PhotonFeature): Address {
  const p = f.properties;
  // Région / province / wilaya (state) et département / comté (county)
  if ((p.type === 'state' || p.type === 'county') && p.name) {
    const kind = p.type === 'state' ? 'region' : 'department';
    const secondary = [kind === 'region' ? 'Région' : ['Département', p.state].filter(Boolean).join(' · '), p.country].filter(Boolean).join(', ');
    const lat = f.geometry.coordinates[1], lng = f.geometry.coordinates[0];
    return { label: [p.name, p.state && kind === 'department' ? p.state : undefined, p.country].filter(Boolean).join(', '), main: p.name, secondary, countryCode: p.countrycode?.toUpperCase(), kind, lat, lng, radiusKm: extentRadiusKm(p.extent, lat, lng) };
  }
  const city = p.city ?? p.town ?? p.village ?? p.locality;
  const street = p.street ? `${p.housenumber ? `${p.housenumber} ` : ''}${p.street}` : undefined;
  const kind = p.type === 'house' ? 'address' : p.type === 'street' ? 'street' : ['city', 'town', 'village', 'locality', 'district'].includes(p.type ?? '') ? 'city' : p.osm_value === 'postcode' ? 'postcode' : 'poi';
  const main = kind === 'city' ? (p.name ?? city ?? '') : street && p.name && p.name !== p.street ? `${p.name}, ${street}` : (street ?? p.name ?? city ?? '');
  const secondary = [[p.postcode, kind === 'city' ? undefined : city].filter(Boolean).join(' '), kind === 'city' ? p.state ?? p.county : undefined, p.country].filter(Boolean).join(', ');
  return {
    label: [main, secondary].filter(Boolean).join(', '), main, secondary,
    city: city ?? (kind === 'city' ? p.name : undefined), postalCode: p.postcode, countryCode: p.countrycode?.toUpperCase(), kind,
    lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
  };
}

/** Rayon (km) couvrant l'emprise [ouest, nord, est, sud] d'un résultat Photon, depuis son centre. */
export function extentRadiusKm(extent: [number, number, number, number] | undefined, lat: number, lng: number): number | undefined {
  if (!extent || extent.length !== 4) return undefined;
  const [w, n, e, so] = extent;
  const d = Math.max(...[[n, w], [n, e], [so, w], [so, e]].map(([la, lo]) => haversineKm(lat, lng, la, lo)));
  return Number.isFinite(d) && d > 0 ? Math.ceil(d) : undefined;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Région ou département français (référentiel local). */
export function fromAdminArea(a: AdminArea): Address {
  const main = a.kind === 'department' ? `${a.name} (${a.code})` : a.name;
  const secondary = a.kind === 'department' ? `Département · ${a.region}, France` : 'Région, France';
  return {
    label: [main, a.kind === 'department' ? a.region : undefined, 'France'].filter(Boolean).join(', '),
    main, secondary, countryCode: 'FR', kind: a.kind, lat: a.lat, lng: a.lng, radiusKm: a.radiusKm,
  };
}

/** Résultat de la Géoplateforme (Base Adresse Nationale, France). */
export function fromGeopf(f: GeopfFeature): Address {
  const p = f.properties;
  const kind = p.type === 'housenumber' ? 'address' : p.type === 'street' ? 'street' : p.type === 'municipality' ? 'city' : 'poi';
  const main = kind === 'city' ? p.city ?? p.name ?? p.label : p.name ?? p.label;
  const secondary = kind === 'city' ? [p.postcode, p.context?.split(',').slice(1).join(',').trim()].filter(Boolean).join(' · ') : [p.postcode, p.city].filter(Boolean).join(' ');
  return {
    label: p.label, main, secondary: [secondary, 'France'].filter(Boolean).join(', '),
    city: p.city, postalCode: p.postcode, countryCode: 'FR', kind,
    lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
  };
}

/**
 * Géocodage direct (autocomplétion) et inverse, par pays :
 * - Google ou Mapbox si une clé est configurée (restreints au pays choisi) ;
 * - sinon France : Géoplateforme IGN / Base Adresse Nationale (adresses, villes, codes postaux) ;
 * - autres pays (tous les pays du monde) : Photon (OpenStreetMap), limité à l'emprise du pays puis filtré sur le pays.
 * Résultats mis en cache (Redis).
 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger('Geocoding');
  constructor(private cfg: AppConfig, private redis: RedisService) {}

  async search(q: string, opts: SearchOptions = {}): Promise<Address[]> {
    const query = q.trim().replace(/\s+/g, ' ');
    const country = opts.country?.toUpperCase();
    const limit = opts.limit ?? 7;
    const key = `geo:s3:${country ?? '*'}:${opts.near ? `${opts.near.lat.toFixed(1)},${opts.near.lng.toFixed(1)}` : ''}:${query.toLowerCase()}`;
    const cached = await this.redis.getJson<Address[]>(key);
    if (cached) return cached;
    let out: Address[] = [];
    let failed = false;
    try {
      if (this.cfg.googleMapsKey) out = await this.google(query, country);
      else if (this.cfg.mapboxToken) out = await this.mapbox(query, country, opts.near);
      else {
        if (country === 'FR') out = await this.geopf(query, opts.near, limit).catch(() => []);
        // Hors France, ou rien trouvé (ex. lieu-dit, point d'intérêt) : OpenStreetMap
        if (!out.length) out = await this.photon(query, country, opts.near, limit);
      }
    } catch (e) {
      // Service externe indisponible : les régions et départements (référentiel local) restent proposés
      this.logger.warn(`Recherche d'adresse indisponible : ${(e as Error).message}`);
      failed = true;
    }
    // France : régions et départements (absents de la Base Adresse Nationale), proposés en tête
    if (country === 'FR') out = [...searchAdminAreas(query, 3).map(fromAdminArea), ...out];
    out = dedupe(out).slice(0, limit);
    if (out.length && !failed) await this.redis.setJson(key, out, 86_400);
    return out;
  }

  async reverse(lat: number, lng: number): Promise<Address | null> {
    const key = `geo:rev2:${lat.toFixed(5)},${lng.toFixed(5)}`;
    const cached = await this.redis.getJson<Address>(key);
    if (cached) return cached;
    let out: Address | null = null;
    try {
      if (this.cfg.googleMapsKey) {
        const j = await getJson<{ results: Array<{ formatted_address: string; address_components: Array<{ long_name: string; short_name: string; types: string[] }> }> }>(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=fr&key=${this.cfg.googleMapsKey}`);
        const first = j.results?.[0];
        if (first) {
          const comp = (t: string) => first.address_components.find((c) => c.types.includes(t));
          out = { label: first.formatted_address, city: comp('locality')?.long_name, postalCode: comp('postal_code')?.long_name, countryCode: comp('country')?.short_name, lat, lng };
        }
      } else {
        const j = await getJson<{ features: PhotonFeature[] }>(`${PHOTON}/reverse?lat=${lat}&lon=${lng}&lang=fr&limit=1`);
        const f = j.features?.[0];
        if (f) out = { ...fromPhoton(f), lat, lng };
        // France : adresse postale officielle (BAN), plus précise
        if (out?.countryCode === 'FR' || (!out && lat > 41 && lat < 51.5 && lng > -5.5 && lng < 10)) {
          const g = await getJson<{ features: GeopfFeature[] }>(`${GEOPF}/reverse?lat=${lat}&lon=${lng}&limit=1`).catch(() => null);
          const gf = g?.features?.[0];
          if (gf) out = { ...fromGeopf(gf), lat, lng };
        }
      }
    } catch (e) {
      this.logger.warn(`Géocodage inverse indisponible : ${(e as Error).message}`);
    }
    if (out) await this.redis.setJson(key, out, 86_400);
    return out;
  }

  private async geopf(q: string, near: SearchOptions['near'], limit: number): Promise<Address[]> {
    // Code postal seul (« 75011 ») ou nom de ville : recherche des communes ; sinon adresses (autocomplétion)
    const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : '';
    const j = await getJson<{ features: GeopfFeature[] }>(`${GEOPF}/search?q=${encodeURIComponent(q)}&autocomplete=1&limit=${limit}${bias}${/^\d{2,5}$/.test(q) ? '&type=municipality' : ''}`);
    return (j.features ?? []).map(fromGeopf);
  }

  private async photon(q: string, country: string | undefined, near: SearchOptions['near'], limit: number): Promise<Address[]> {
    const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : '';
    // Photon ne filtre pas par pays : on limite la recherche à l'emprise du pays, puis on filtre sur le code pays
    const run = async (bbox?: number[]) => {
      const j = await getJson<{ features: PhotonFeature[] }>(
        `${PHOTON}/api/?q=${encodeURIComponent(q)}&lang=fr&limit=${country ? (bbox ? 15 : 25) : limit}${bias}${bbox ? `&bbox=${bbox.join(',')}` : ''}`);
      return (j.features ?? []).map(fromPhoton).filter((a) => !country || countryMatches(country, a.countryCode));
    };
    const box = country ? COUNTRY_BBOX[country] : undefined;
    const out = box ? await run(box) : [];
    // Pays sans emprise connue, ou rien dans l'emprise : recherche mondiale filtrée sur le pays
    return out.length ? out : run();
  }

  private async google(q: string, country?: string): Promise<Address[]> {
    const j = await getJson<{ results: Array<{ formatted_address: string; geometry: { location: { lat: number; lng: number } }; address_components: Array<{ long_name: string; short_name: string; types: string[] }> }> }>(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}${country ? `&components=country:${country}` : ''}&language=fr&key=${this.cfg.googleMapsKey}`);
    return (j.results ?? []).map((x) => {
      const comp = (t: string) => x.address_components.find((c) => c.types.includes(t));
      return { label: x.formatted_address, city: comp('locality')?.long_name, postalCode: comp('postal_code')?.long_name, countryCode: comp('country')?.short_name, lat: x.geometry.location.lat, lng: x.geometry.location.lng };
    });
  }

  private async mapbox(q: string, country?: string, near?: SearchOptions['near']): Promise<Address[]> {
    const j = await getJson<{ features: Array<{ place_name: string; text: string; center: [number, number]; place_type: string[]; context?: Array<{ id: string; text: string; short_code?: string }> }> }>(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json?autocomplete=true&language=fr&limit=7${country ? `&country=${country.toLowerCase()}` : ''}${near ? `&proximity=${near.lng},${near.lat}` : ''}&access_token=${this.cfg.mapboxToken}`);
    return (j.features ?? []).map((f) => ({
      label: f.place_name, main: f.text, city: f.context?.find((c) => c.id.startsWith('place'))?.text, postalCode: f.context?.find((c) => c.id.startsWith('postcode'))?.text,
      countryCode: (f.context?.find((c) => c.id.startsWith('country'))?.short_code ?? country)?.toUpperCase(), kind: f.place_type[0], lat: f.center[1], lng: f.center[0],
    }));
  }
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

function dedupe(list: Address[]): Address[] {
  const seen = new Set<string>();
  return list.filter((a) => {
    const k = a.label.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
