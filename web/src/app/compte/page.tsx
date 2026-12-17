'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Guard } from '@/components/Guard';
import { SupportPanel } from '@/components/Support';
import { Alert, Button, Card, Empty, Field, Input, LinkButton, Modal, PageHeader, Select, StatusBadge, Table, Tabs } from '@/components/ui';
import { api, download } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { date, dateTime, eur } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS, GEARBOX, MOTORISATIONS, VEHICLE_TYPES } from '@/lib/labels';

interface Req { id: string; reference: string; status: string; category: string; createdAt: string; address: string; service: { name: string }; vehicle: { brand: string; model: string }; quotes: Array<{ totalTtcCents: number }> }
interface Vehicle { id: string; type: string; brand: string; model: string; plate?: string; motorisation: string; gearbox?: string; year?: number }

export default function AccountPage() {
  return (
    <Guard roles={['CUSTOMER']}>
      <Suspense>
        <Account />
      </Suspense>
    </Guard>
  );
}

function Account() {
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') ?? 'demandes');
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <PageHeader title={`Bonjour ${user?.firstName ?? ''}`} subtitle={user?.isGuest ? 'Compte invité — créez un mot de passe pour retrouver votre historique.' : undefined} actions={<LinkButton href="/depannage" variant="accent">Nouveau dépannage</LinkButton>} />
      <Tabs tabs={[['demandes', 'Mes demandes'], ['vehicules', 'Mes véhicules'], ['factures', 'Factures'], ['support', 'Assistance'], ['profil', 'Profil']]} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === 'demandes' && <Requests />}
        {tab === 'vehicules' && <Vehicles />}
        {tab === 'factures' && <Invoices />}
        {tab === 'support' && <SupportPanel requestId={params.get('request') ?? undefined} />}
        {tab === 'profil' && <Profile />}
      </div>
    </div>
  );
}

function Requests() {
  const { data } = useApi<Req[]>('/requests?scope=all');
  if (!data) return null;
  if (!data.length) return <Empty>Aucune demande pour le moment.</Empty>;
  return (
    <div className="space-y-2">
      {data.map((r) => (
        <Link key={r.id} href={`/demandes/${r.id}`}>
          <Card className="mb-2 flex items-center justify-between gap-3 p-4 hover:bg-slate-50">
            <div className="flex items-center gap-3">
              <span className="text-2xl">{CATEGORY_ICONS[r.category]}</span>
              <div>
                <div className="font-semibold">{r.service.name}</div>
                <div className="text-xs text-slate-500">{r.reference} · {dateTime(r.createdAt)} · {r.vehicle.brand} {r.vehicle.model}</div>
              </div>
            </div>
            <div className="text-right">
              <StatusBadge status={r.status} />
              {r.quotes.at(-1) && <div className="mt-1 text-sm font-semibold">{eur(r.quotes.at(-1)!.totalTtcCents)}</div>}
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}

const EMPTY_V = { type: 'CITY_CAR', brand: '', model: '', plate: '', motorisation: 'PETROL', gearbox: 'MANUAL', year: '' };

function Vehicles() {
  const v = useApi<Vehicle[]>('/customers/vehicles');
  const [edit, setEdit] = useState<{ id?: string; f: typeof EMPTY_V } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!edit) return;
    setError(null);
    const body = { ...edit.f, plate: edit.f.plate || undefined, year: edit.f.year ? Number(edit.f.year) : undefined };
    try {
      await api(edit.id ? `/customers/vehicles/${edit.id}` : '/customers/vehicles', { method: edit.id ? 'PUT' : 'POST', body });
      setEdit(null);
      void v.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const remove = async (id: string) => {
    if (!confirm('Supprimer ce véhicule ?')) return;
    await api(`/customers/vehicles/${id}`, { method: 'DELETE' });
    void v.reload();
  };
  return (
    <div className="space-y-3">
      <Button onClick={() => setEdit({ f: EMPTY_V })}>Ajouter un véhicule</Button>
      <Table
        head={['Véhicule', 'Type', 'Motorisation', 'Immatriculation', '']}
        rows={(v.data ?? []).map((x) => [
          `${x.brand} ${x.model}${x.year ? ` (${x.year})` : ''}`, VEHICLE_TYPES[x.type], MOTORISATIONS[x.motorisation], x.plate ?? '—',
          <div key="a" className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEdit({ id: x.id, f: { ...EMPTY_V, ...x, plate: x.plate ?? '', gearbox: x.gearbox ?? 'MANUAL', year: x.year ? String(x.year) : '' } })}>Modifier</Button>
            <Button size="sm" variant="ghost" onClick={() => remove(x.id)}>Supprimer</Button>
          </div>,
        ])}
        empty="Aucun véhicule enregistré"
      />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Modifier le véhicule' : 'Nouveau véhicule'}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type"><Select value={edit.f.type} options={VEHICLE_TYPES} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, type: e.target.value } })} /></Field>
            <Field label="Motorisation"><Select value={edit.f.motorisation} options={MOTORISATIONS} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, motorisation: e.target.value } })} /></Field>
            <Field label="Marque"><Input value={edit.f.brand} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, brand: e.target.value } })} /></Field>
            <Field label="Modèle"><Input value={edit.f.model} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, model: e.target.value } })} /></Field>
            <Field label="Immatriculation"><Input value={edit.f.plate} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, plate: e.target.value.toUpperCase() } })} /></Field>
            <Field label="Année"><Input type="number" value={edit.f.year} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, year: e.target.value } })} /></Field>
            <Field label="Boîte"><Select value={edit.f.gearbox} options={GEARBOX} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, gearbox: e.target.value } })} /></Field>
            <div className="sm:col-span-2"><Alert>{error}</Alert></div>
            <Button className="sm:col-span-2" onClick={save}>Enregistrer</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Invoices() {
  const { data } = useApi<Array<{ id: string; number: string; kind: string; issuerName: string; totalTtcCents: number; issuedAt: string }>>('/invoices');
  return (
    <Table
      head={['Numéro', 'Date', 'Émetteur', 'Montant TTC', '']}
      rows={(data ?? []).map((i) => [
        `${i.kind === 'CREDIT_NOTE' ? 'Avoir ' : ''}${i.number}`, date(i.issuedAt), i.issuerName, eur(i.totalTtcCents),
        <Button key="d" size="sm" variant="secondary" onClick={() => download(`/invoices/${i.id}/pdf`, `${i.number}.pdf`)}>PDF</Button>,
      ])}
      empty="Aucune facture"
    />
  );
}

function Profile() {
  const me = useApi<{ firstName: string; lastName: string; email?: string; phone: string; isGuest: boolean }>('/customers/me');
  const [f, setF] = useState({ firstName: '', lastName: '', email: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { logout } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (me.data) setF({ firstName: me.data.firstName, lastName: me.data.lastName, email: me.data.email ?? '' });
  }, [me.data]);
  const save = async () => {
    setError(null);
    try {
      await api('/customers/me', { method: 'PATCH', body: { ...f, email: f.email || undefined } });
      setMsg('Profil enregistré');
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const del = async () => {
    if (!confirm('Supprimer définitivement votre compte ? Vos données personnelles seront anonymisées ; les factures sont conservées conformément à la loi.')) return;
    try {
      await api('/auth/account', { method: 'DELETE' });
      await logout();
      router.push('/');
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Prénom"><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
          <Field label="Nom"><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
        </div>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Téléphone"><Input value={me.data?.phone ?? ''} disabled /></Field>
        <Alert tone="green">{msg}</Alert>
        <Alert>{error}</Alert>
        <Button onClick={save}>Enregistrer</Button>
      </Card>
      <Card className="space-y-3">
        <h3 className="font-semibold">Données personnelles</h3>
        <p className="text-sm text-slate-600">Vous pouvez demander l’accès, la rectification ou la suppression de vos données. La suppression anonymise votre compte ; les données de facturation sont conservées pendant la durée légale.</p>
        <Button variant="danger" onClick={del}>Supprimer mon compte</Button>
      </Card>
    </div>
  );
}
