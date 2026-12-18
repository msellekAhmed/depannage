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

/** Zone desservie : Europe et Afrique du Nord (Canaries, Açores et Islande compris). Le pays précis est contrôlé à part. */
export function isInServiceRegion(p: LatLng): boolean {
  return p.lat >= 18 && p.lat <= 72 && p.lng >= -32 && p.lng <= 45;
}
