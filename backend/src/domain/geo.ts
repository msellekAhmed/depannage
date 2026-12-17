export interface LatLng {
  lat: number;
  lng: number;
}

/** Distance orthodromique (m). N'est jamais utilisée seule pour le classement (CLI-004). */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function isValidFrenchishCoordinate(p: LatLng): boolean {
  // France métropolitaine + Corse (+ marge). Les DROM pourront être ajoutés par configuration.
  return p.lat >= 41 && p.lat <= 51.5 && p.lng >= -5.8 && p.lng <= 10;
}
