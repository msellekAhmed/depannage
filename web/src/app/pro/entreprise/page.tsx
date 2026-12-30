'use client';
import { useCountry } from '@/lib/country';
import { useEffect, useState } from 'react';
import { Guard } from '@/components/Guard';
import { Area, AreaEditor, Doc, DocList, DocUpload, PVehicle, Svc, VehicleEditor } from '@/components/ProEditors';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Stat, StatusBadge, Table, Tabs } from '@/components/ui';
import { api, ApiError, refreshSession } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, eur } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { blockerLabel, PROVIDER_VEHICLES, VERIFICATION } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { t, useLang, tServer } from '@/lib/i18n';

interface Company {
  id: string; legalName: string; tradeName?: string; countryCode?: string; siret: string; vatNumber?: string; billingEmail: string; billingAddress: string; verificationStatus: string; rejectionReason?: string;
  members: Array<{ id: string; role: string; active: boolean; user: { id: string; firstName: string; lastName: string; phone: string; email?: string } }>;
  providers: Array<{ id: string; userId: string; availability: string; authorizedByCompany: boolean; verificationStatus: string; activeVehicleId?: string; ratingAvg: number; ratingCount: number; services: Array<{ serviceId: string }> }>;
  vehicles: PVehicle[]; serviceAreas: Area[]; documents: Doc[];
}
const ROLES = { OWNER: 'Responsable', MANAGER: 'Gestionnaire', TECHNICIAN: 'Dépanneur' };
const AVAIL: Record<string, [string, 'green' | 'amber' | 'gray']> = { EN_LIGNE: ['En ligne', 'green'], OCCUPE: ['Occupé', 'amber'], HORS_LIGNE: ['Hors ligne', 'gray'] };

export default function CompanyPage() {
  useLang();
  return (
    <Guard roles={['COMPANY_ADMIN']}>
      <Inner />
    </Guard>
  );
}

function Inner() {
  useLang();
  const c = useApi<Company>('/companies/me');
  const services = useApi<Svc[]>('/catalog/services');
  const [tab, setTab] = useState('equipe');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useRealtime({ 'request:status': () => void c.reload(), 'mission:assigned': () => void c.reload() }, { onResync: () => void c.reload() });

  if (!c.data || !services.data) return c.error ? <div className="p-10 text-center">{c.error.message}</div> : <Spinner />;
  const co = c.data;
  const reload = () => void c.reload();
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setError(null);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
      reload();
    } catch (e) {
      const ae = e as ApiError;
      const blockers = (ae.details as { blockers?: string[] } | undefined)?.blockers;
      setError(blockers ? `${ae.message} : ${blockers.map(blockerLabel).join(' · ')}` : ae.details ? `${ae.message} — ${JSON.stringify(ae.details)}` : ae.message);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <PageHeader title={co.tradeName ?? co.legalName} subtitle={<>{t('N° d’entreprise')}{' '}{co.siret} · <Badge tone={co.verificationStatus === 'APPROUVE' ? 'green' : 'amber'}>{VERIFICATION[co.verificationStatus]}</Badge></>} />
      {co.verificationStatus === 'COMPLEMENT_REQUIRED' && <Alert tone="amber">{t('Compléments demandés : {rejectionReason}', { rejectionReason: co.rejectionReason })}</Alert>}
      {(['KBIS', 'INSURANCE_RC_PRO'] as const).some((t) => !co.documents.some((d) => d.type === t && d.status !== 'REJECTED')) && (
        <Alert tone="blue">
          {t('📄 Rappel : ajoutez le Kbis et l’attestation d’assurance RC Pro de l’entreprise (onglet « Documents »). Facultatifs pour démarrer, ils rassurent les clients et accélèrent la validation.')}
        </Alert>
      )}
      <Alert tone="green">{msg}</Alert>
      <Alert>{error}</Alert>
      <Tabs tabs={[['equipe', t('Équipe')], ['interventions', t('Interventions')], ['revenus', t('Encaissements')], ['vehicules', t('Véhicules')], ['zones', t('Zones')], ['documents', t('Documents')], ['parametres', t('Paramètres')]]} value={tab} onChange={setTab} />
      {tab === 'equipe' && <Team co={co} services={services.data} run={run} />}
      {tab === 'interventions' && <Interventions co={co} />}
      {tab === 'revenus' && <Revenue co={co} />}
      {tab === 'vehicules' && <VehicleEditor vehicles={co.vehicles} basePath="/companies/me/vehicles" onDone={reload} />}
      {tab === 'zones' && <AreaEditor areas={co.serviceAreas} basePath="/companies/me/areas" onDone={reload} />}
      {tab === 'documents' && (
        <div className="space-y-3">
          <DocUpload types={['KBIS', 'INSURANCE_RC_PRO', 'HIGHWAY_APPROVAL', 'PROFESSIONAL_CERTIFICATE', 'VEHICLE_REGISTRATION', 'INSURANCE_VEHICLE', 'OTHER']} forCompany vehicles={co.vehicles} onDone={reload} />
          <DocList docs={co.documents} />
        </div>
      )}
      {tab === 'parametres' && <Settings co={co} run={run} />}
    </div>
  );
}

function Team({ co, services, run }: { co: Company; services: Svc[]; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  useLang();
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', email: '', role: 'TECHNICIAN' });
  const [edit, setEdit] = useState<{ providerId: string; name: string; serviceIds: string[]; vehicleId: string } | null>(null);
  const { user } = useAuth();
  const patch = (id: string, body: object, ok?: string) => run(() => api(`/companies/me/members/${id}`, { method: 'PATCH', body }), ok);
  return (
    <div className="space-y-3">
      <Table
        head={['Collaborateur', t('Rôle'), 'Dossier', t('Disponibilité'), 'Note', 'Actions']}
        rows={co.members.map((m) => {
          const p = co.providers.find((x) => x.userId === m.user.id);
          return [
            <div key="n"><div className="font-medium">{m.user.firstName} {m.user.lastName}</div><div className="text-xs text-slate-500">{m.user.phone}</div></div>,
            <div key="r">{ROLES[m.role as keyof typeof ROLES]}{!m.active && <Badge>{t('Inactif')}</Badge>}</div>,
            p ? <Badge key="v" tone={p.verificationStatus === 'APPROUVE' ? 'green' : 'amber'}>{VERIFICATION[p.verificationStatus]}</Badge> : '—',
            p ? <Badge key="a" tone={AVAIL[p.availability][1]}>{t(AVAIL[p.availability][0])}</Badge> : '—',
            p ? `★ ${p.ratingCount ? p.ratingAvg.toFixed(1) : '—'}` : '—',
            p ? (
              <div key="x" className="flex flex-wrap gap-1">
                <Button size="sm" variant="secondary" onClick={() => setEdit({ providerId: p.id, name: m.user.firstName, serviceIds: p.services.map((s) => s.serviceId), vehicleId: p.activeVehicleId ?? '' })}>{t('Compétences')}</Button>
                <Button size="sm" variant={p.authorizedByCompany ? 'ghost' : 'primary'} onClick={() => run(() => api(`/companies/me/members/${p.id}`, { method: 'PATCH', body: { authorized: !p.authorizedByCompany } }))}>{p.authorizedByCompany ? t('Retirer l’autorisation') : t('Autoriser')}</Button>
                {p.availability === 'HORS_LIGNE' && p.authorizedByCompany && m.active && <Button size="sm" onClick={() => patch(p.id, { goOnline: true }, t('{firstName} est en ligne : il reçoit les demandes de sa zone sur son téléphone.', { firstName: m.user.firstName }))}>{t('Mettre en ligne')}</Button>}
                {p.availability === 'EN_LIGNE' && <Button size="sm" variant="ghost" onClick={() => patch(p.id, { forceOffline: true })}>{t('Mettre hors ligne')}</Button>}
                <Button size="sm" variant="ghost" onClick={() => run(() => api(`/companies/me/members/${p.id}`, { method: 'PATCH', body: { active: !m.active } }))}>{m.active ? t('Désactiver') : t('Réactiver')}</Button>
              </div>
            ) : m.user.id === user?.id ? (
              <Button key="x" size="sm" variant="secondary" onClick={() => run(async () => { await api('/companies/me/me-as-technician', { body: {} }); await refreshSession(); }, t('Vous pouvez maintenant intervenir : passez en ligne ici ou depuis « Espace pro ».'))}>{t('J’interviens aussi')}</Button>
            ) : null,
          ];
        })}
      />
      <Button onClick={() => setAdd(true)}>{t('Ajouter un collaborateur')}</Button>
      <Modal open={add} onClose={() => setAdd(false)} title={t('Nouveau collaborateur')}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Prénom')}><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
            <Field label={t('Nom')}><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
            <Field label={t('Téléphone')}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
            <Field label={t('Rôle')}><Select value={f.role} options={ROLES} onChange={(e) => setF({ ...f, role: e.target.value })} /></Field>
          </div>
          <p className="text-xs text-slate-500">{t('Le collaborateur reçoit un e-mail pour activer son compte. Il est autorisé d’office (véhicule libre et prestations courantes attribués, modifiables via « Compétences ») ; sa pièce d’identité et son permis peuvent être ajoutés plus tard.')}</p>
          <Button className="w-full" onClick={() => run(async () => { await api('/companies/me/members', { body: { ...f, email: f.email || undefined } }); setAdd(false); }, t('Invitation envoyée'))}>{t('Créer et inviter')}</Button>
        </div>
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={t('Compétences et véhicule — {v}', { v: edit?.name ?? '' })}>
        {edit && (
          <div className="space-y-3">
            <div className="grid gap-1">
              {services.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.serviceIds.includes(s.id)} onChange={() => setEdit({ ...edit, serviceIds: edit.serviceIds.includes(s.id) ? edit.serviceIds.filter((x) => x !== s.id) : [...edit.serviceIds, s.id] })} />{tServer(s.name)}</label>
              ))}
            </div>
            <Field label={t('Véhicule attribué')}><Select value={edit.vehicleId} placeholder={t('Aucun')} options={Object.fromEntries(co.vehicles.filter((v) => v.active).map((v) => [v.id, `${PROVIDER_VEHICLES[v.type]} ${v.plate}`]))} onChange={(e) => setEdit({ ...edit, vehicleId: e.target.value })} /></Field>
            <Button className="w-full" onClick={() => run(async () => { await api(`/companies/me/members/${edit.providerId}`, { method: 'PATCH', body: { serviceIds: edit.serviceIds, vehicleId: edit.vehicleId || null } }); setEdit(null); }, t('Collaborateur mis à jour'))}>{t('Enregistrer')}</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Interventions({ co }: { co: Company }) {
  useLang();
  const [scope, setScope] = useState('active');
  const { data } = useApi<Array<{ id: string; reference: string; status: string; address: string; createdAt: string; currency?: string; service: { name: string }; intervention?: { providerId: string }; quotes: Array<{ totalTtcCents: number }> }>>(`/companies/me/interventions?scope=${scope}`, [scope]);
  const name = (pid?: string) => {
    const p = co.providers.find((x) => x.id === pid);
    const m = p && co.members.find((x) => x.user.id === p.userId);
    return m ? `${m.user.firstName} ${m.user.lastName}` : '—';
  };
  return (
    <div className="space-y-3">
      <Tabs tabs={[['active', t('En cours')], ['all', t('Toutes')]]} value={scope} onChange={setScope} />
      <Table head={[t('Référence'), 'Prestation', 'Adresse', t('Dépanneur'), 'Statut', 'Montant', 'Date']} rows={(data ?? []).map((r) => [r.reference, tServer(r.service.name), r.address, name(r.intervention?.providerId), <StatusBadge key="s" status={r.status} />, r.quotes.at(-1) ? eur(r.quotes.at(-1)!.totalTtcCents, r.currency) : '—', dateTime(r.createdAt)])} empty={t('Aucune intervention')} />
    </div>
  );
}

function Revenue({ co }: { co: Company }) {
  useLang();
  const { data } = useApi<{ completedMissions: number; cashCollectedCents: number; averagePriceCents: number; platformFeesCents: number; missionsByMember: Array<{ providerId: string; count: number; cashCollectedCents: number }> }>('/companies/me/revenue');
  const { countries } = useCountry();
  const cur = countries.find((c) => c.code === (co.countryCode ?? 'FR'))?.currency ?? 'EUR';
  if (!data) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="text-sm text-slate-500">{t('30 derniers jours')}</div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label={t('Missions réalisées')} value={data.completedMissions} />
        <Stat label={t('Encaissé (espèces)')} value={eur(data.cashCollectedCents, cur)} hint={t('Déclaré par vos techniciens')} />
        <Stat label={t('Prix moyen')} value={eur(data.averagePriceCents, cur)} />
        <Stat label={t('Frais plateforme')} value={eur(data.platformFeesCents, cur)} hint={t('0 % de commission')} />
      </div>
      <Table head={['Collaborateur', 'Missions', t('Encaissé')]} rows={data.missionsByMember.map((m) => { const p = co.providers.find((x) => x.id === m.providerId); const u = co.members.find((x) => x.user.id === p?.userId)?.user; return [u ? `${u.firstName} ${u.lastName}` : m.providerId, m.count, eur(m.cashCollectedCents, cur)]; })} empty={t('Aucune mission sur la période')} />
    </div>
  );
}

function Settings({ co, run }: { co: Company; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  useLang();
  const [f, setF] = useState({ tradeName: '', billingEmail: '', billingAddress: '', vatNumber: '' });
  useEffect(() => setF({ tradeName: co.tradeName ?? '', billingEmail: co.billingEmail, billingAddress: co.billingAddress, vatNumber: co.vatNumber ?? '' }), [co]);
  return (
    <Card className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Nom commercial')}><Input value={f.tradeName} onChange={(e) => setF({ ...f, tradeName: e.target.value })} /></Field>
        <Field label={t('N° TVA')}><Input value={f.vatNumber} onChange={(e) => setF({ ...f, vatNumber: e.target.value })} /></Field>
        <Field label={t('E-mail de facturation')}><Input value={f.billingEmail} onChange={(e) => setF({ ...f, billingEmail: e.target.value })} /></Field>
        <Field label={t('Adresse de facturation')}><Input value={f.billingAddress} onChange={(e) => setF({ ...f, billingAddress: e.target.value })} /></Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => run(() => api('/companies/me', { method: 'PATCH', body: { ...f, vatNumber: f.vatNumber || undefined, tradeName: f.tradeName || undefined } }), t('Enregistré'))}>{t('Enregistrer')}</Button>
        {['BROUILLON', 'COMPLEMENT_REQUIRED', 'REFUSE'].includes(co.verificationStatus) && <Button variant="accent" onClick={() => run(() => api('/companies/me/submit', { method: 'POST' }), t('Dossier envoyé pour vérification'))}>{t('Envoyer le dossier entreprise')}</Button>}
      </div>
    </Card>
  );
}
