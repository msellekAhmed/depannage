import { DocLike, missingDocuments } from './eligibility.service';

const future = new Date(Date.now() + 86_400_000 * 30);
const past = new Date(Date.now() - 86_400_000);
const indep = { id: 'p1', kind: 'INDEPENDENT' as const, companyId: null, activeVehicleId: 'v1' };
const d = (type: DocLike['type'], scope: Partial<DocLike>, expiresAt: Date | null = future, status = 'VALID'): DocLike =>
  ({ type, status, expiresAt, providerId: null, companyId: null, providerVehicleId: null, ...scope });
const full: DocLike[] = [
  d('ID_CARD', { providerId: 'p1' }), d('DRIVING_LICENSE', { providerId: 'p1' }), d('KBIS', { providerId: 'p1' }, null),
  d('INSURANCE_RC_PRO', { providerId: 'p1' }), d('VEHICLE_REGISTRATION', { providerVehicleId: 'v1' }, null), d('INSURANCE_VEHICLE', { providerVehicleId: 'v1' }),
];

describe('Éligibilité documentaire (REG-012, T05)', () => {
  it('dossier complet → aucun manque', () => {
    expect(missingDocuments(indep, full)).toEqual([]);
  });
  it('assurance expirée → missions bloquées', () => {
    const docs = full.map((x) => (x.type === 'INSURANCE_RC_PRO' ? { ...x, expiresAt: past } : x));
    expect(missingDocuments(indep, docs)).toContain('INSURANCE_RC_PRO');
  });
  it('document refusé non pris en compte', () => {
    const docs = full.map((x) => (x.type === 'KBIS' ? { ...x, status: 'REJECTED' } : x));
    expect(missingDocuments(indep, docs)).toContain('KBIS');
  });
  it('exigence spécifique à la prestation et à l’autoroute', () => {
    expect(missingDocuments(indep, full, ['PROFESSIONAL_CERTIFICATE'])).toEqual(['PROFESSIONAL_CERTIFICATE']);
    expect(missingDocuments(indep, full, [], { locationType: 'HIGHWAY' })).toEqual(['HIGHWAY_APPROVAL']);
  });
  it('collaborateur : documents entreprise portés par la société', () => {
    const member = { id: 'm1', kind: 'COMPANY_MEMBER' as const, companyId: 'c1', activeVehicleId: 'v9' };
    const docs = [
      d('ID_CARD', { providerId: 'm1' }), d('DRIVING_LICENSE', { providerId: 'm1' }), d('KBIS', { companyId: 'c1' }),
      d('INSURANCE_RC_PRO', { companyId: 'c1' }), d('VEHICLE_REGISTRATION', { providerVehicleId: 'v9' }), d('INSURANCE_VEHICLE', { providerVehicleId: 'v9' }),
    ];
    expect(missingDocuments(member, docs)).toEqual([]);
    expect(missingDocuments(member, docs.filter((x) => x.companyId !== 'c1'))).toEqual(expect.arrayContaining(['KBIS', 'INSURANCE_RC_PRO']));
  });
});
