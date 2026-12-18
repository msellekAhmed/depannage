import { PricingRule } from '@prisma/client';
import { normalizePhone } from '../modules/auth/phone';
import { fromGeopf, fromPhoton } from '../modules/geo/geocoding.service';
import { PricingService } from '../modules/pricing/pricing.service';
import { isInServiceRegion } from './geo';

describe('International : téléphones, adresses, prix par pays', () => {
  it('normalise les numéros nationaux selon le pays choisi', () => {
    expect(normalizePhone('06 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('06 12 34 56 78', 'MA')).toBe('+212612345678');
    expect(normalizePhone('0550 12 34 56', 'DZ')).toBe('+213550123456');
    expect(normalizePhone('0470 12 34 56', 'BE')).toBe('+32470123456');
    expect(normalizePhone('612 345 678', 'ES')).toBe('+34612345678');
    expect(normalizePhone('0041 79 123 45 67')).toBe('+41791234567');
    expect(normalizePhone('+216 20 123 456', 'FR')).toBe('+21620123456');
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('0612')).toBeNull();
  });

  it('zone desservie : Europe et Afrique du Nord', () => {
    expect(isInServiceRegion({ lat: 48.85, lng: 2.35 })).toBe(true); // Paris
    expect(isInServiceRegion({ lat: 33.57, lng: -7.59 })).toBe(true); // Casablanca
    expect(isInServiceRegion({ lat: 36.75, lng: 3.06 })).toBe(true); // Alger
    expect(isInServiceRegion({ lat: 40.71, lng: -74 })).toBe(false); // New York
  });

  it('libellés d’adresse lisibles (OpenStreetMap / Base Adresse Nationale)', () => {
    const street = fromPhoton({ geometry: { coordinates: [-7.62, 33.59] }, properties: { housenumber: '12', street: 'Boulevard Zerktouni', postcode: '20000', city: 'Casablanca', country: 'Maroc', countrycode: 'MA', type: 'house' } });
    expect(street).toMatchObject({ main: '12 Boulevard Zerktouni', secondary: '20000 Casablanca, Maroc', countryCode: 'MA', kind: 'address', city: 'Casablanca', lat: 33.59 });
    const city = fromPhoton({ geometry: { coordinates: [4.35, 50.85] }, properties: { name: 'Bruxelles', state: 'Région de Bruxelles-Capitale', country: 'Belgique', countrycode: 'BE', type: 'city' } });
    expect(city).toMatchObject({ main: 'Bruxelles', kind: 'city', city: 'Bruxelles' });
    const fr = fromGeopf({ geometry: { coordinates: [2.37, 48.86] }, properties: { label: 'Paris 11e Arrondissement', name: 'Paris 11e Arrondissement', city: 'Paris', postcode: '75011', context: '75, Paris, Île-de-France', type: 'municipality' } });
    expect(fr).toMatchObject({ kind: 'city', postalCode: '75011', countryCode: 'FR' });
  });

  it('barème converti dans la devise du pays ; tarif réglementé autoroute en France uniquement', () => {
    const rule = { refBasePriceCents: 9000, refTravelFeeCents: 3000, refPerKmCents: 250, maxTotalCents: 50000, regulatedPriceCents: 14950, regulatedLocationTypes: ['HIGHWAY'] } as unknown as PricingRule;
    expect(PricingService.localize(rule, { priceFactor: 1, highwayRegulated: true })).toMatchObject({ refBasePriceCents: 9000, regulatedPriceCents: 14950 });
    expect(PricingService.localize(rule, { priceFactor: 4, highwayRegulated: false })).toMatchObject({ refBasePriceCents: 36000, refTravelFeeCents: 12000, refPerKmCents: 1000, maxTotalCents: 200000, regulatedPriceCents: null, regulatedLocationTypes: [] });
  });
});
