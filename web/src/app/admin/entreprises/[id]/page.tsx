'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { DecisionBar, DocReview } from '@/components/admin/Verification';
import { Guard } from '@/components/Guard';
import { Badge, Card, PageHeader, Spinner, Table } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { PROVIDER_VEHICLES, VERIFICATION } from '@/lib/labels';

interface C {
  id: string; legalName: string; tradeName?: string; siret: string; vatNumber?: string; headOfficeAddress: string; legalRepresentative: string; billingEmail: string; ibanLast4?: string; verificationStatus: string;
  members: Array<{ id: string; role: string; active: boolean; user: { firstName: string; lastName: string; phone: string } }>;
  providers: Array<{ id: string; userId: string; verificationStatus: string; availability: string }>;
  vehicles: Array<{ id: string; type: string; plate: string; documents: Array<{ id: string; type: string; status: string; expiresAt?: string; createdAt: string; fileId: string }> }>;
  documents: Array<{ id: string; type: string; status: string; expiresAt?: string; createdAt: string; fileId: string }>;
}

export default function AdminCompany() {
  return <Guard roles={['ADMIN', 'SUPPORT']}><Inner /></Guard>;
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const d = useApi<C>(`/admin/companies/${id}`);
  if (!d.data) return <Spinner />;
  const c = d.data;
  const reload = () => void d.reload();
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8">
      <Link href="/admin" className="text-sm text-brand-700">← Back-office</Link>
      <PageHeader title={c.legalName} subtitle={<>SIRET {c.siret} · <Badge tone={c.verificationStatus === 'APPROUVE' ? 'green' : 'amber'}>{VERIFICATION[c.verificationStatus]}</Badge></>} />
      <DecisionBar status={c.verificationStatus} path={`/admin/companies/${id}/decision`} onDone={reload} />
      <Card className="grid gap-2 text-sm sm:grid-cols-2">
        <div>Nom commercial : {c.tradeName ?? '—'}</div><div>TVA : {c.vatNumber ?? '—'}</div>
        <div>Siège : {c.headOfficeAddress}</div><div>Représentant : {c.legalRepresentative}</div>
        <div>Facturation : {c.billingEmail}</div><div>IBAN : {c.ibanLast4 ? `•••• ${c.ibanLast4}` : '—'}</div>
      </Card>
      <DocReview docs={c.documents} title="Documents de l’entreprise" onDone={reload} />
      <Card>
        <h3 className="mb-2 font-semibold">Collaborateurs</h3>
        <Table head={['Nom', 'Rôle', 'Téléphone', 'Actif']} rows={c.members.map((m) => [`${m.user.firstName} ${m.user.lastName}`, m.role, m.user.phone, m.active ? 'Oui' : 'Non'])} />
        <div className="mt-2 flex flex-wrap gap-2">{c.providers.map((p) => <Link key={p.id} href={`/admin/pros/${p.id}`} className="text-sm text-brand-700 underline">Dossier {p.id.slice(0, 8)} ({VERIFICATION[p.verificationStatus]})</Link>)}</div>
      </Card>
      {c.vehicles.map((v) => <DocReview key={v.id} docs={v.documents} title={`Véhicule ${PROVIDER_VEHICLES[v.type]} ${v.plate}`} onDone={reload} />)}
    </div>
  );
}
