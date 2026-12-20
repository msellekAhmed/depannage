'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { DecisionBar, DocReview } from '@/components/admin/Verification';
import { Guard } from '@/components/Guard';
import { Alert, Badge, Card, PageHeader, Spinner, Table } from '@/components/ui';
import { dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { blockerLabel, DOC_TYPES, EQUIPMENT, PROVIDER_VEHICLES, VERIFICATION } from '@/lib/labels';

interface P {
  id: string; kind: string; verificationStatus: string; availability: string; siret?: string; legalStatus?: string; address?: string; ratingAvg: number; ratingCount: number;
  completedMissions?: number; rejectionReason?: string; blockers: string[]; documentsRequired: boolean; missingDocuments: string[]; serviceDocumentGaps: Array<{ name: string; missing: string[] }>;
  user: { firstName: string; lastName: string; phone: string; email?: string; createdAt: string }; company?: { id: string; legalName: string; verificationStatus: string };
  services: Array<{ serviceId: string; service: { name: string } }>; ownedVehicles: Array<{ id: string; type: string; plate: string; equipment: string[] }>; activeVehicle?: { plate: string; type: string };
  serviceAreas: Array<{ name: string; radiusKm: number }>;
  documents: Array<{ id: string; type: string; status: string; expiresAt?: string; rejectionReason?: string; createdAt: string; fileId: string }>;
  companyDocuments: Array<{ id: string; type: string; status: string; expiresAt?: string; createdAt: string; fileId: string }>;
  vehicleDocuments: Array<{ id: string; type: string; status: string; expiresAt?: string; createdAt: string; fileId: string }>;
  reviews: Array<{ id: string; overall: number; comment?: string; createdAt: string }>;
}

export default function AdminProvider() {
  return <Guard roles={['ADMIN', 'SUPPORT']}><Inner /></Guard>;
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const d = useApi<P>(`/admin/providers/${id}`);
  if (!d.data) return <Spinner />;
  const p = d.data;
  const reload = () => void d.reload();
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8">
      <Link href="/admin" className="text-sm text-brand-700">← Back-office</Link>
      <PageHeader title={`${p.user.firstName} ${p.user.lastName}`} subtitle={<>{p.kind === 'INDEPENDENT' ? 'Indépendant' : `Collaborateur de ${p.company?.legalName}`} · <Badge tone={p.verificationStatus === 'APPROUVE' ? 'green' : 'amber'}>{VERIFICATION[p.verificationStatus]}</Badge> · {p.availability}</>} />
      <DecisionBar status={p.verificationStatus} path={`/admin/providers/${id}/decision`} onDone={reload} />
      {p.blockers.length > 0 && <Alert tone="amber">Blocages d’éligibilité : {p.blockers.map(blockerLabel).join(' · ')}</Alert>}
      {p.serviceDocumentGaps.length > 0 && (
        <Alert tone={p.documentsRequired ? 'amber' : 'blue'}>
          {p.documentsRequired ? 'Prestations bloquées (justificatif réglementaire manquant, le professionnel apparaît « non disponible pour ce service » aux clients)' : 'Certificats de prestation manquants (facultatifs pendant le lancement : le professionnel reste visible et sollicitable, un rappel lui est affiché)'} : {p.serviceDocumentGaps.map((g) => `${g.name} — ${g.missing.map((d) => DOC_TYPES[d] ?? d).join(', ')}`).join(' · ')}
        </Alert>
      )}
      {p.missingDocuments.length > 0 && (
        <Alert tone={p.documentsRequired ? 'amber' : 'blue'}>
          Justificatifs manquants ou non validés : {p.missingDocuments.map((d) => DOC_TYPES[d] ?? d).join(', ')}.{' '}
          {p.documentsRequired ? 'Ils sont obligatoires pour valider le dossier.' : 'Facultatifs pendant le lancement : vous pouvez valider le dossier, un rappel est affiché au dépanneur.'}
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="space-y-1 text-sm">
          <div className="font-semibold">Identité</div>
          <div>{p.user.phone} · {p.user.email}</div>
          <div>SIRET : {p.siret ?? '—'} · {p.legalStatus}</div>
          <div>{p.address}</div>
          <div>Inscrit le {dateTime(p.user.createdAt)}</div>
          {p.company && <Link href={`/admin/entreprises/${p.company.id}`} className="text-brand-700 underline">Fiche entreprise</Link>}
        </Card>
        <Card className="space-y-1 text-sm">
          <div className="font-semibold">Activité</div>
          <div>★ {p.ratingCount ? p.ratingAvg.toFixed(2) : '—'} ({p.ratingCount} avis)</div>
          <div>Prestations : {p.services.map((s) => s.service.name).join(', ') || '—'}</div>
          <div>Zones : {p.serviceAreas.map((a) => `${a.name} (${a.radiusKm} km)`).join(', ') || '—'}</div>
          <div>Véhicule actif : {p.activeVehicle ? `${PROVIDER_VEHICLES[p.activeVehicle.type]} ${p.activeVehicle.plate}` : '—'}</div>
        </Card>
        <Card className="space-y-1 text-sm">
          <div className="font-semibold">Derniers avis</div>
          {p.reviews.slice(0, 5).map((r) => <div key={r.id}>★ {r.overall.toFixed(1)} {r.comment && `— ${r.comment}`}</div>)}
          {!p.reviews.length && <div className="text-slate-500">Aucun avis</div>}
        </Card>
      </div>
      <DocReview docs={p.documents} title="Documents personnels" onDone={reload} />
      {p.vehicleDocuments.length > 0 && <DocReview docs={p.vehicleDocuments} title="Documents du véhicule actif" onDone={reload} />}
      {p.companyDocuments.length > 0 && <DocReview docs={p.companyDocuments} title="Documents de l’entreprise" onDone={reload} />}
      {p.ownedVehicles.length > 0 && (
        <Card>
          <h3 className="mb-2 font-semibold">Véhicules</h3>
          <Table head={['Type', 'Immatriculation', 'Équipements']} rows={p.ownedVehicles.map((v) => [PROVIDER_VEHICLES[v.type], v.plate, v.equipment.map((e) => EQUIPMENT[e]).join(', ')])} />
        </Card>
      )}
    </div>
  );
}
