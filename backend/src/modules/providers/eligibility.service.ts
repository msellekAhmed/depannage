import { Injectable } from '@nestjs/common';
import { DocumentType, LocationType, ProviderKind } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../../common/settings/settings.service';

/** Documents obligatoires de base (DEP-002). Les prestations peuvent en exiger d'autres (Service.requiredDocuments). */
export const BASE_REQUIRED_DOCS: Record<'INDEPENDENT' | 'COMPANY' | 'MEMBER' | 'VEHICLE', DocumentType[]> = {
  INDEPENDENT: ['ID_CARD', 'DRIVING_LICENSE', 'KBIS', 'INSURANCE_RC_PRO'],
  COMPANY: ['KBIS', 'INSURANCE_RC_PRO'],
  MEMBER: ['ID_CARD', 'DRIVING_LICENSE'],
  VEHICLE: ['VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE'],
};

export interface DocLike {
  type: DocumentType;
  status: string;
  expiresAt: Date | null;
  providerId: string | null;
  companyId: string | null;
  providerVehicleId: string | null;
}

export const isDocValid = (d: Pick<DocLike, 'status' | 'expiresAt'>, at = new Date()) => d.status === 'VALID' && (!d.expiresAt || d.expiresAt > at);

/**
 * Vérifie qu'un professionnel dispose de tous les documents valides requis pour une prestation donnée
 * (REG-012, T05). Un document peut être porté par le professionnel, son entreprise ou le véhicule.
 */
export function missingDocuments(
  p: { id: string; kind: ProviderKind; companyId: string | null; activeVehicleId: string | null },
  docs: DocLike[],
  serviceRequired: DocumentType[] = [],
  opts: { locationType?: LocationType; at?: Date; base?: boolean } = {},
): DocumentType[] {
  const at = opts.at ?? new Date();
  const valid = docs.filter((d) => isDocValid(d, at));
  const has = (type: DocumentType, scope: 'provider' | 'company' | 'vehicle' | 'any') =>
    valid.some((d) => {
      if (d.type !== type) return false;
      if (scope === 'provider') return d.providerId === p.id;
      if (scope === 'company') return !!p.companyId && d.companyId === p.companyId;
      if (scope === 'vehicle') return !!p.activeVehicleId && d.providerVehicleId === p.activeVehicleId;
      return d.providerId === p.id || (!!p.companyId && d.companyId === p.companyId) || (!!p.activeVehicleId && d.providerVehicleId === p.activeVehicleId);
    });
  const missing = new Set<DocumentType>();
  if (opts.base === false) {
    // Justificatifs de base facultatifs : seules les exigences réglementaires / de prestation s'appliquent
    serviceRequired.forEach((t) => !has(t, 'any') && missing.add(t));
    if (opts.locationType === 'HIGHWAY' && !has('HIGHWAY_APPROVAL', 'any')) missing.add('HIGHWAY_APPROVAL');
    return [...missing];
  }
  if (p.kind === 'INDEPENDENT') BASE_REQUIRED_DOCS.INDEPENDENT.forEach((t) => !has(t, 'provider') && missing.add(t));
  else {
    BASE_REQUIRED_DOCS.MEMBER.forEach((t) => !has(t, 'provider') && missing.add(t));
    BASE_REQUIRED_DOCS.COMPANY.forEach((t) => !has(t, 'company') && missing.add(t));
  }
  if (p.activeVehicleId) BASE_REQUIRED_DOCS.VEHICLE.forEach((t) => !has(t, 'vehicle') && missing.add(t));
  serviceRequired.forEach((t) => !has(t, 'any') && missing.add(t));
  // Interventions sur autoroute / voie express : agrément spécifique
  if (opts.locationType === 'HIGHWAY' && !has('HIGHWAY_APPROVAL', 'any')) missing.add('HIGHWAY_APPROVAL');
  return [...missing];
}

@Injectable()
export class EligibilityService {
  constructor(private prisma: PrismaService, private settings: SettingsService) {}

  /** Les justificatifs de base sont-ils obligatoires (paramètre admin `providers.documentsRequired`) ? */
  async documentsRequired(): Promise<boolean> {
    return !!(await this.settings.get('providers.documentsRequired'));
  }

  /** Justificatifs de base manquants ou non encore validés (pour les rappels, même s'ils sont facultatifs). */
  /** Prestations proposées mais bloquées faute du justificatif qu'elles exigent (ex. attestation de capacité pour le remorquage). */
  async serviceDocumentGaps(providerId: string): Promise<Array<{ serviceId: string; code: string; name: string; missing: DocumentType[] }>> {
    const p = await this.prisma.providerProfile.findUniqueOrThrow({ where: { id: providerId }, include: { services: { where: { active: true }, include: { service: true } } } });
    const docs = await this.docsFor([p]);
    return p.services
      .filter((ps) => ps.service.requiredDocuments.length)
      .map((ps) => ({ serviceId: ps.serviceId, code: ps.service.code, name: ps.service.name, missing: missingDocuments(p, docs, ps.service.requiredDocuments, { base: false }) }))
      .filter((g) => g.missing.length);
  }

  async missingBaseDocuments(providerId: string): Promise<DocumentType[]> {
    const p = await this.prisma.providerProfile.findUniqueOrThrow({ where: { id: providerId } });
    return missingDocuments(p, await this.docsFor([p]));
  }

  async docsFor(providers: Array<{ id: string; companyId: string | null; activeVehicleId: string | null }>): Promise<DocLike[]> {
    const ids = providers.map((p) => p.id);
    const companyIds = providers.map((p) => p.companyId).filter((x): x is string => !!x);
    const vehicleIds = providers.map((p) => p.activeVehicleId).filter((x): x is string => !!x);
    return this.prisma.providerDocument.findMany({
      where: { status: 'VALID', OR: [{ providerId: { in: ids } }, { companyId: { in: companyIds } }, { providerVehicleId: { in: vehicleIds } }] },
      select: { type: true, status: true, expiresAt: true, providerId: true, companyId: true, providerVehicleId: true },
    });
  }

  /** Motifs empêchant un professionnel de passer EN_LIGNE (REG-011, REG-016, §3.3). */
  async blockers(providerId: string): Promise<string[]> {
    const p = await this.prisma.providerProfile.findUniqueOrThrow({
      where: { id: providerId },
      include: { company: true, activeVehicle: true, services: { where: { active: true } }, user: true },
    });
    const out: string[] = [];
    if (p.user.deletedAt) out.push('ACCOUNT_DELETED');
    if (p.verificationStatus !== 'APPROUVE') out.push(`PROFILE_${p.verificationStatus}`);
    if (p.kind === 'COMPANY_MEMBER') {
      if (!p.company || p.company.verificationStatus !== 'APPROUVE') out.push('COMPANY_NOT_APPROVED');
      if (!p.authorizedByCompany) out.push('NOT_AUTHORIZED_BY_COMPANY');
      const m = await this.prisma.companyMember.findFirst({ where: { userId: p.userId, companyId: p.companyId ?? undefined, active: true } });
      if (!m) out.push('MEMBERSHIP_INACTIVE');
    }
    if (!p.activeVehicle || !p.activeVehicle.active) out.push('NO_ACTIVE_VEHICLE');
    if (!p.services.length) out.push('NO_SERVICES');
    if (await this.documentsRequired()) {
      const missing = missingDocuments(p, await this.docsFor([p]));
      if (missing.length) out.push(...missing.map((m) => `MISSING_DOC_${m}`));
    }
    return out;
  }
}
