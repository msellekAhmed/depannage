'use client';
import Link from 'next/link';
import { useState } from 'react';
import { DynamicMap } from '../DynamicMap';
import { dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS, STATUS, VERIFICATION } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { Badge, Input, Select, StatusBadge, Table, Tabs } from '../ui';
import { Paged, Pager } from './Pager';

const vTone = (s: string) => (s === 'APPROUVE' ? 'green' : ['REFUSE', 'SUSPENDU', 'EXPIRE'].includes(s) ? 'red' : 'amber') as 'green' | 'red' | 'amber';

export function ProvidersList() {
  const [status, setStatus] = useState('SOUMIS');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const d = useApi<Paged<{ id: string; kind: string; verificationStatus: string; availability: string; siret?: string; user: { firstName: string; lastName: string; phone: string }; company?: { legalName: string }; updatedAt: string }>>(
    `/admin/providers?page=${page}${status ? `&status=${status}` : ''}${q.length > 1 ? `&q=${encodeURIComponent(q)}` : ''}`, [page, status, q],
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Select className="max-w-xs" value={status} placeholder="Tous les statuts" options={VERIFICATION} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
        <Input className="max-w-xs" placeholder="Nom, téléphone, SIRET…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Table
        head={['Professionnel', 'Type', 'Entreprise', 'Dossier', 'Disponibilité', 'Mis à jour']}
        rows={(d.data?.items ?? []).map((p) => [
          <Link key="l" href={`/admin/pros/${p.id}`} className="font-medium text-brand-700 hover:underline">{p.user.firstName} {p.user.lastName}</Link>,
          p.kind === 'INDEPENDENT' ? 'Indépendant' : 'Salarié', p.company?.legalName ?? '—', <Badge key="v" tone={vTone(p.verificationStatus)}>{VERIFICATION[p.verificationStatus]}</Badge>, p.availability, dateTime(p.updatedAt),
        ])}
      />
      <Pager data={d.data} onPage={setPage} />
    </div>
  );
}

export function CompaniesList() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const d = useApi<Paged<{ id: string; legalName: string; siret: string; verificationStatus: string; _count: { members: number; vehicles: number }; createdAt: string }>>(`/admin/companies?page=${page}${status ? `&status=${status}` : ''}`, [page, status]);
  return (
    <div className="space-y-3">
      <Select className="max-w-xs" value={status} placeholder="Tous les statuts" options={VERIFICATION} onChange={(e) => setStatus(e.target.value)} />
      <Table
        head={['Entreprise', 'SIRET', 'Statut', 'Collaborateurs', 'Véhicules', 'Créée le']}
        rows={(d.data?.items ?? []).map((c) => [
          <Link key="l" href={`/admin/entreprises/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.legalName}</Link>, c.siret,
          <Badge key="v" tone={vTone(c.verificationStatus)}>{VERIFICATION[c.verificationStatus]}</Badge>, c._count.members, c._count.vehicles, dateTime(c.createdAt),
        ])}
      />
      <Pager data={d.data} onPage={setPage} />
    </div>
  );
}

interface ReqRow { id: string; reference: string; status: string; category: string; lat: number; lng: number; city?: string; postalCode?: string; createdAt: string; assignedProviderId?: string; searchRound: number; service: { name: string }; customer: { firstName: string; lastName: string }; _count: { offers: number } }

export function RequestsList() {
  const [view, setView] = useState('active');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const path = view === 'active' ? '/admin/interventions' : '/admin/requests';
  const d = useApi<Paged<ReqRow>>(`${path}?page=${page}&pageSize=50${status ? `&status=${status}` : ''}${view === 'unassigned' ? '&unassigned=true' : ''}${q.length > 1 ? `&q=${encodeURIComponent(q)}` : ''}`, [path, page, status, q, view]);
  useRealtime({ 'request:status': () => void d.reload(), 'request:unassigned': () => void d.reload() });
  const items = d.data?.items ?? [];
  return (
    <div className="space-y-3">
      <Tabs tabs={[['active', 'Interventions en cours'], ['all', 'Toutes les demandes'], ['unassigned', 'Sans dépanneur']]} value={view} onChange={(v) => { setView(v); setPage(1); }} />
      {view !== 'active' && (
        <div className="flex flex-wrap gap-2">
          <Select className="max-w-xs" value={status} placeholder="Tous les statuts" options={Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label]))} onChange={(e) => setStatus(e.target.value)} />
          <Input className="max-w-xs" placeholder="Référence ou ville" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {items.length > 0 && (
        <DynamicMap center={[items[0].lat, items[0].lng]} zoom={10} className="h-96" markers={items.map((r) => ({ id: r.id, lat: r.lat, lng: r.lng, icon: r.assignedProviderId ? 'truck' : 'car', label: `${r.reference} — ${r.service.name} (${STATUS[r.status]?.label})` }))} />
      )}
      <Table
        head={['Référence', 'Prestation', 'Client', 'Lieu', 'Statut', 'Sollicitations', 'Créée']}
        rows={items.map((r) => [
          <Link key="l" href={`/admin/demandes/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.reference}</Link>,
          `${CATEGORY_ICONS[r.category]} ${r.service.name}`, `${r.customer.firstName} ${r.customer.lastName}`, `${r.city ?? ''} ${r.postalCode ?? ''}`,
          <StatusBadge key="s" status={r.status} />, `${r._count.offers} (tour ${r.searchRound})`, dateTime(r.createdAt),
        ])}
      />
      <Pager data={d.data} onPage={setPage} />
    </div>
  );
}
