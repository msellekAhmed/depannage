'use client';
import { useState } from 'react';
import { eur } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS, STATUS } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { Card, Field, Input, Select, Spinner, Stat } from '../ui';

interface Dash {
  users: number; providers: number; companies: number; providersValidated: number; providersOnline: number; requests: number; missionsInProgress: number; missionsCompleted: number;
  unassigned: number; cancellations: number; completedWithPriceCount: number; declaredCashCents: number; averagePriceCents: number; averageGapToRecommendedBps: number | null;
  byStatus: Record<string, number>; byCategory: Record<string, number>;
}

export function Dashboard() {
  const [f, setF] = useState({ from: '', to: '', city: '', department: '', category: '' });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v).map(([k, v]) => [k, k === 'from' || k === 'to' ? new Date(v).toISOString() : v])).toString();
  const d = useApi<Dash>(`/admin/dashboard?${qs}`, [qs]);
  useRealtime({ 'request:status': () => void d.reload(), 'request:unassigned': () => void d.reload() });
  return (
    <div className="space-y-6">
      <Card className="grid gap-3 sm:grid-cols-5">
        <Field label="Du"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label="Au"><Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <Field label="Ville"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
        <Field label="Département"><Input value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} placeholder="75" /></Field>
        <Field label="Catégorie"><Select value={f.category} placeholder="Toutes" options={Object.fromEntries(Object.keys(CATEGORY_ICONS).map((c) => [c, `${CATEGORY_ICONS[c]} ${c}`]))} onChange={(e) => setF({ ...f, category: e.target.value })} /></Field>
      </Card>
      {!d.data ? <Spinner /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Utilisateurs" value={d.data.users} />
            <Stat label="Professionnels" value={d.data.providers} hint={`${d.data.providersValidated} validés · ${d.data.providersOnline} en ligne`} />
            <Stat label="Entreprises" value={d.data.companies} />
            <Stat label="Demandes" value={d.data.requests} hint={`${d.data.unassigned} sans dépanneur`} />
            <Stat label="Missions en cours" value={d.data.missionsInProgress} />
            <Stat label="Missions terminées" value={d.data.missionsCompleted} hint={`${d.data.cancellations} annulations`} />
            <Stat label="Encaissé par les pros (espèces)" value={eur(d.data.declaredCashCents)} hint={`${d.data.completedWithPriceCount} missions · prix moyen ${eur(d.data.averagePriceCents)}`} />
            <Stat label="Écart au prix recommandé" value={d.data.averageGapToRecommendedBps == null ? '—' : `${d.data.averageGapToRecommendedBps > 0 ? '+' : ''}${(d.data.averageGapToRecommendedBps / 100).toFixed(1).replace('.', ',')} %`} hint="Moyenne prix pratiqué / recommandé · 0 € de frais plateforme" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="mb-3 font-semibold">Demandes par statut</h3>
              <Bars data={Object.fromEntries(Object.entries(d.data.byStatus).map(([k, v]) => [STATUS[k]?.label ?? k, v]))} />
            </Card>
            <Card>
              <h3 className="mb-3 font-semibold">Demandes par catégorie</h3>
              <Bars data={Object.fromEntries(Object.entries(d.data.byCategory).map(([k, v]) => [`${CATEGORY_ICONS[k] ?? ''} ${k}`, v]))} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Bars({ data }: { data: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(data));
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return <div className="text-sm text-slate-500">Aucune donnée</div>;
  return (
    <div className="space-y-2">
      {entries.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[160px,1fr,40px] items-center gap-2 text-sm">
          <span className="truncate text-slate-600">{k}</span>
          <div className="h-3 rounded-full bg-slate-100"><div className="h-3 rounded-full bg-brand-500" style={{ width: `${(v / max) * 100}%` }} /></div>
          <span className="text-right font-medium">{v}</span>
        </div>
      ))}
    </div>
  );
}
