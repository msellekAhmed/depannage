import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import { SettingsService } from '../../common/settings/settings.service';
import { haversineMeters, LatLng } from '../../domain/geo';

export interface RouteEstimate {
  distanceMeters: number;
  durationSeconds: number;
  source: 'google' | 'mapbox' | 'estimate';
}

/**
 * Distances et temps de trajet routiers (§21.4). Adaptateurs Google Distance Matrix / Mapbox Matrix,
 * avec repli sur une estimation (distance × facteur routier / vitesse moyenne) en cas d'indisponibilité.
 */
@Injectable()
export class RoutingService {
  private readonly logger = new Logger('Routing');
  constructor(private cfg: AppConfig, private settings: SettingsService) {}

  async estimate(from: LatLng, to: LatLng): Promise<RouteEstimate> {
    const [r] = await this.matrix([from], to);
    return r;
  }

  /** Plusieurs origines → une destination (candidats → client). */
  async matrix(origins: LatLng[], dest: LatLng): Promise<RouteEstimate[]> {
    if (!origins.length) return [];
    try {
      if (this.cfg.routingProvider === 'google' && this.cfg.googleMapsKey) return await this.google(origins, dest);
      if (this.cfg.routingProvider === 'mapbox' && this.cfg.mapboxToken) return await this.mapbox(origins, dest);
    } catch (e) {
      this.logger.warn(`Service d’itinéraire indisponible, repli estimation : ${(e as Error).message}`);
    }
    return this.fallback(origins, dest);
  }

  private async fallback(origins: LatLng[], dest: LatLng): Promise<RouteEstimate[]> {
    const speed = await this.settings.get('geo.averageSpeedKmh');
    const factor = await this.settings.get('geo.roadFactor');
    return origins.map((o) => {
      const d = Math.round(haversineMeters(o, dest) * factor);
      return { distanceMeters: d, durationSeconds: Math.round(d / ((speed * 1000) / 3600)) + 120, source: 'estimate' as const };
    });
  }

  private async google(origins: LatLng[], dest: LatLng): Promise<RouteEstimate[]> {
    const url = new URL('https://maps.googleapis.com/maps/api/distancematrix/json');
    url.searchParams.set('origins', origins.map((o) => `${o.lat},${o.lng}`).join('|'));
    url.searchParams.set('destinations', `${dest.lat},${dest.lng}`);
    url.searchParams.set('departure_time', 'now');
    url.searchParams.set('key', this.cfg.googleMapsKey);
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const json = (await res.json()) as { rows: Array<{ elements: Array<{ status: string; distance: { value: number }; duration: { value: number }; duration_in_traffic?: { value: number } }> }> };
    return json.rows.map((row, i) => {
      const el = row.elements[0];
      if (el?.status !== 'OK') return this.fallbackOne(origins[i], dest);
      return { distanceMeters: el.distance.value, durationSeconds: el.duration_in_traffic?.value ?? el.duration.value, source: 'google' as const };
    });
  }

  private async mapbox(origins: LatLng[], dest: LatLng): Promise<RouteEstimate[]> {
    const coords = [...origins, dest].map((p) => `${p.lng},${p.lat}`).join(';');
    const sources = origins.map((_, i) => i).join(';');
    const url = `https://api.mapbox.com/directions-matrix/v1/mapbox/driving-traffic/${coords}?sources=${sources}&destinations=${origins.length}&annotations=distance,duration&access_token=${this.cfg.mapboxToken}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const json = (await res.json()) as { distances: number[][]; durations: number[][] };
    return origins.map((o, i) => {
      const d = json.distances?.[i]?.[0];
      const t = json.durations?.[i]?.[0];
      return d == null || t == null ? this.fallbackOne(o, dest) : { distanceMeters: Math.round(d), durationSeconds: Math.round(t), source: 'mapbox' as const };
    });
  }

  private fallbackOne(o: LatLng, dest: LatLng): RouteEstimate {
    const d = Math.round(haversineMeters(o, dest) * 1.35);
    return { distanceMeters: d, durationSeconds: Math.round(d / 10.5) + 120, source: 'estimate' };
  }
}
