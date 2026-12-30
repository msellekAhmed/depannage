'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Guard } from '@/components/Guard';
import { CustomerWelcome } from '@/components/CustomerWelcome';
import { SupportPanel } from '@/components/Support';
import { Alert, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, StatusBadge, Table, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, eur } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS, GEARBOX, MOTORISATIONS, VEHICLE_TYPES } from '@/lib/labels';
import { t, useLang, tServer } from '@/lib/i18n';

interface Req { currency?: string; id: string; reference: string; status: string; category: string; createdAt: string; address: string; service: { name: string }; vehicle: { brand: string; model: string }; quotes: Array<{ totalTtcCents: number }>; intervention?: { finalPriceCents: number | null } | null }
interface Vehicle { id: string; type: string; brand: string; model: string; plate?: string; motorisation: string; gearbox?: string; year?: number }

export default function AccountPage() {
  useLang();
  return (
    <Guard roles={['CUSTOMER']}>
      <Suspense>
        <Account />
      </Suspense>
    </Guard>
  );
}

function Account() {
  useLang();
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') ?? 'demandes');
  const { user } = useAuth();
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <PageHeader title={t('Bonjour {v}', { v: user?.firstName ?? '' })} subtitle={user?.isGuest ? t('Compte invité — créez un mot de passe pour retrouver votre historique.') : undefined} />
      <CustomerWelcome onTab={(x) => { setTab(x); document.getElementById('compte-onglets')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />
      <div id="compte-onglets" className="scroll-mt-24" />
      <Tabs tabs={[['demandes', t('Mes demandes')], ['vehicules', t('Mes véhicules')], ['support', t('Assistance')], ['profil', t('Profil')]]} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === 'demandes' && <Requests />}
        {tab === 'vehicules' && <Vehicles />}
        {tab === 'support' && <SupportPanel requestId={params.get('request') ?? undefined} />}
        {tab === 'profil' && <Profile />}
      </div>
    </div>
  );
}

function Requests() {
  useLang();
  const { data } = useApi<Req[]>('/requests?scope=all');
  if (!data) return null;
  if (!data.length) return <Empty>{t('Aucune demande pour le moment.')}</Empty>;
  return (
    <div className="space-y-2">
      {data.map((r) => (
        <Link key={r.id} href={`/demandes/${r.id}`}>
          <Card className="mb-2 flex items-center justify-between gap-3 p-4 hover:bg-slate-50">
            <div className="flex items-center gap-3">
              <span className="text-2xl">{CATEGORY_ICONS[r.category]}</span>
              <div>
                <div className="font-semibold">{tServer(r.service.name)}</div>
                <div className="text-xs text-slate-500">{r.reference} · {dateTime(r.createdAt)} · {r.vehicle.brand} {r.vehicle.model}</div>
              </div>
            </div>
            <div className="text-right">
              <StatusBadge status={r.status} />
              {(r.intervention?.finalPriceCents ?? r.quotes.at(-1)?.totalTtcCents) != null && <div className="mt-1 text-sm font-semibold">{eur(r.intervention?.finalPriceCents ?? r.quotes.at(-1)!.totalTtcCents, r.currency)} <span className="text-xs font-normal text-slate-500">{t('espèces')}</span></div>}
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}

const EMPTY_V = { type: 'CITY_CAR', brand: '', model: '', plate: '', motorisation: 'PETROL', gearbox: 'MANUAL', year: '' };

function Vehicles() {
  useLang();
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
    if (!confirm(t('Supprimer ce véhicule ?'))) return;
    await api(`/customers/vehicles/${id}`, { method: 'DELETE' });
    void v.reload();
  };
  return (
    <div className="space-y-3">
      <Button onClick={() => setEdit({ f: EMPTY_V })}>{t('Ajouter un véhicule')}</Button>
      <Table
        head={[t('Véhicule'), 'Type', 'Motorisation', 'Immatriculation', '']}
        rows={(v.data ?? []).map((x) => [
          `${x.brand} ${x.model}${x.year ? ` (${x.year})` : ''}`, VEHICLE_TYPES[x.type], MOTORISATIONS[x.motorisation], x.plate ?? '—',
          <div key="a" className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEdit({ id: x.id, f: { ...EMPTY_V, ...x, plate: x.plate ?? '', gearbox: x.gearbox ?? 'MANUAL', year: x.year ? String(x.year) : '' } })}>{t('Modifier')}</Button>
            <Button size="sm" variant="ghost" onClick={() => remove(x.id)}>{t('Supprimer')}</Button>
          </div>,
        ])}
        empty={t('Aucun véhicule enregistré')}
      />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('Modifier le véhicule') : t('Nouveau véhicule')}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Type')}><Select value={edit.f.type} options={VEHICLE_TYPES} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, type: e.target.value } })} /></Field>
            <Field label={t('Motorisation')}><Select value={edit.f.motorisation} options={MOTORISATIONS} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, motorisation: e.target.value } })} /></Field>
            <Field label={t('Marque')}><Input value={edit.f.brand} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, brand: e.target.value } })} /></Field>
            <Field label={t('Modèle')}><Input value={edit.f.model} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, model: e.target.value } })} /></Field>
            <Field label={t('Immatriculation')}><Input value={edit.f.plate} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, plate: e.target.value.toUpperCase() } })} /></Field>
            <Field label={t('Année')}><Input type="number" value={edit.f.year} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, year: e.target.value } })} /></Field>
            <Field label={t('Boîte')}><Select value={edit.f.gearbox} options={GEARBOX} onChange={(e) => setEdit({ ...edit, f: { ...edit.f, gearbox: e.target.value } })} /></Field>
            <div className="sm:col-span-2"><Alert>{error}</Alert></div>
            <Button className="sm:col-span-2" onClick={save}>{t('Enregistrer')}</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Profile() {
  useLang();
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
      setMsg(t('Profil enregistré'));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const del = async () => {
    if (!confirm(t('Supprimer définitivement votre compte ? Vos données personnelles seront anonymisées ; l’historique des interventions est conservé de façon anonyme.'))) return;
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
          <Field label={t('Prénom')}><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
          <Field label={t('Nom')}><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
        </div>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={t('Téléphone')}><Input value={me.data?.phone ?? ''} disabled /></Field>
        <Alert tone="green">{msg}</Alert>
        <Alert>{error}</Alert>
        <Button onClick={save}>{t('Enregistrer')}</Button>
      </Card>
      <Card className="space-y-3">
        <h3 className="font-semibold">{t('Données personnelles')}</h3>
        <p className="text-sm text-slate-600">{t('Vous pouvez demander l’accès, la rectification ou la suppression de vos données. La suppression anonymise votre compte ; l’historique des interventions est conservé de façon anonyme.')}</p>
        <Button variant="danger" onClick={del}>{t('Supprimer mon compte')}</Button>
      </Card>
    </div>
  );
}
