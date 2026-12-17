'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { date, dateTime, eur } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { LOCATION_TYPES } from '@/lib/labels';
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table, Tabs, Textarea } from '../ui';

const cents = (v: string) => Math.round(Number(v.replace(',', '.') || 0) * 100);
const euros = (c?: number | null) => (c == null ? '' : (c / 100).toFixed(2));

interface Svc { id: string; code: string; name: string; description?: string; active: boolean; requiresDestination: boolean; vatRateBps: number; sortOrder: number; defaultPriceType: string }
interface Rule { id: string; serviceId: string; zoneId?: string; refBasePriceCents: number; refTravelFeeCents: number; refPerKmCents: number; refIncludedKm: number; maxTotalCents?: number; maxNightSurchargeBps: number; maxWeekendSurchargeBps: number; regulatedPriceCents?: number; regulatedLocationTypes: string[]; serviceFeeCents: number; nightStartHour: number; nightEndHour: number; active: boolean; effectiveFrom: string; service?: { name: string }; zone?: { name: string } }
interface Zone { id: string; name: string; departments: string[]; active: boolean }

/** ADM-004 : prestations et tarifs de référence (modifiables sans intervention technique). */
export function Catalog() {
  const [tab, setTab] = useState('services');
  const services = useApi<Svc[]>('/admin/services');
  const rules = useApi<Rule[]>('/admin/pricing-rules');
  const zones = useApi<Zone[]>('/admin/zones');
  const [error, setError] = useState<string | null>(null);
  const [rule, setRule] = useState<{ id?: string; f: Record<string, string>; regulated: string[]; active: boolean } | null>(null);
  const [zone, setZone] = useState<{ name: string; departments: string } | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      void services.reload();
      void rules.reload();
      void zones.reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  const openRule = (r?: Rule) =>
    setRule({
      id: r?.id, active: r?.active ?? true, regulated: r?.regulatedLocationTypes ?? [],
      f: {
        serviceId: r?.serviceId ?? services.data?.[0]?.id ?? '', zoneId: r?.zoneId ?? '', base: euros(r?.refBasePriceCents), travel: euros(r?.refTravelFeeCents), perKm: euros(r?.refPerKmCents),
        includedKm: String(r?.refIncludedKm ?? 0), maxTotal: euros(r?.maxTotalCents), night: String((r?.maxNightSurchargeBps ?? 2500) / 100), weekend: String((r?.maxWeekendSurchargeBps ?? 1500) / 100),
        regulatedPrice: euros(r?.regulatedPriceCents), serviceFee: euros(r?.serviceFeeCents ?? 290), nightStart: String(r?.nightStartHour ?? 20), nightEnd: String(r?.nightEndHour ?? 7),
      },
    });
  const saveRule = async () => {
    if (!rule) return;
    const f = rule.f;
    const body = {
      ...(rule.id ? {} : { serviceId: f.serviceId, zoneId: f.zoneId || undefined }),
      refBasePriceCents: cents(f.base), refTravelFeeCents: cents(f.travel), refPerKmCents: cents(f.perKm), refIncludedKm: Number(f.includedKm) || 0,
      maxTotalCents: f.maxTotal ? cents(f.maxTotal) : undefined, maxNightSurchargeBps: Math.round(Number(f.night) * 100), maxWeekendSurchargeBps: Math.round(Number(f.weekend) * 100),
      regulatedPriceCents: f.regulatedPrice ? cents(f.regulatedPrice) : undefined, regulatedLocationTypes: rule.regulated, serviceFeeCents: cents(f.serviceFee),
      nightStartHour: Number(f.nightStart), nightEndHour: Number(f.nightEnd), active: rule.active,
    };
    if (await run(() => api(rule.id ? `/admin/pricing-rules/${rule.id}` : '/admin/pricing-rules', { method: rule.id ? 'PATCH' : 'POST', body }))) setRule(null);
  };

  return (
    <div className="space-y-4">
      <Tabs tabs={[['services', 'Prestations'], ['tarifs', 'Tarifs de référence'], ['zones', 'Zones tarifaires']]} value={tab} onChange={setTab} />
      <Alert tone="amber">Les modifications de tarifs, zones et commissions exigent une connexion avec double authentification et sont tracées dans le journal d’audit.</Alert>
      <Alert>{error}</Alert>
      {tab === 'services' && (
        <Table
          head={['Code', 'Prestation', 'TVA', 'Destination', 'Statut', '']}
          rows={(services.data ?? []).map((s) => [
            <code key="c" className="text-xs">{s.code}</code>, s.name, `${s.vatRateBps / 100} %`, s.requiresDestination ? 'Oui' : 'Non',
            s.active ? <Badge key="a" tone="green">Active</Badge> : <Badge key="a">Inactive</Badge>,
            <Button key="t" size="sm" variant="secondary" onClick={() => run(() => api(`/admin/services/${s.id}`, { method: 'PATCH', body: { active: !s.active } }))}>{s.active ? 'Désactiver' : 'Activer'}</Button>,
          ])}
        />
      )}
      {tab === 'tarifs' && (
        <>
          <Button onClick={() => openRule()}>Nouvelle règle tarifaire</Button>
          <Table
            head={['Prestation', 'Zone', 'Base HT', 'Déplacement HT', 'Km', 'Plafond TTC', 'Réglementé', 'Frais service', 'Statut', '']}
            rows={(rules.data ?? []).map((r) => [
              r.service?.name ?? services.data?.find((s) => s.id === r.serviceId)?.name, r.zone?.name ?? 'National', eur(r.refBasePriceCents), eur(r.refTravelFeeCents),
              `${eur(r.refPerKmCents)} > ${r.refIncludedKm} km`, r.maxTotalCents ? eur(r.maxTotalCents) : '—',
              r.regulatedPriceCents ? `${eur(r.regulatedPriceCents)} (${r.regulatedLocationTypes.map((l) => LOCATION_TYPES[l]).join(', ')})` : '—', eur(r.serviceFeeCents),
              r.active ? <Badge key="a" tone="green">Active</Badge> : <Badge key="a">Inactive</Badge>, <Button key="e" size="sm" variant="secondary" onClick={() => openRule(r)}>Modifier</Button>,
            ])}
          />
        </>
      )}
      {tab === 'zones' && (
        <>
          <Button onClick={() => setZone({ name: '', departments: '' })}>Nouvelle zone</Button>
          <Table head={['Zone', 'Départements', 'Statut']} rows={(zones.data ?? []).map((z) => [z.name, z.departments.join(', '), z.active ? 'Active' : 'Inactive'])} />
        </>
      )}
      <Modal open={!!rule} onClose={() => setRule(null)} title={rule?.id ? 'Modifier la règle tarifaire' : 'Nouvelle règle tarifaire'}>
        {rule && (
          <div className="space-y-3">
            {!rule.id && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Prestation"><Select value={rule.f.serviceId} options={Object.fromEntries((services.data ?? []).map((s) => [s.id, s.name]))} onChange={(e) => setRule({ ...rule, f: { ...rule.f, serviceId: e.target.value } })} /></Field>
                <Field label="Zone"><Select value={rule.f.zoneId} placeholder="National" options={Object.fromEntries((zones.data ?? []).map((z) => [z.id, z.name]))} onChange={(e) => setRule({ ...rule, f: { ...rule.f, zoneId: e.target.value } })} /></Field>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {([['base', 'Base € HT'], ['travel', 'Déplacement € HT'], ['perKm', '€ HT / km'], ['includedKm', 'Km inclus'], ['maxTotal', 'Plafond € TTC'], ['night', 'Majo. nuit max %'], ['weekend', 'Majo. WE max %'], ['serviceFee', 'Frais de service € HT'], ['regulatedPrice', 'Tarif réglementé € TTC'], ['nightStart', 'Début nuit (h)'], ['nightEnd', 'Fin nuit (h)']] as const).map(([k, l]) => (
                <Field key={k} label={l}><Input value={rule.f[k]} onChange={(e) => setRule({ ...rule, f: { ...rule.f, [k]: e.target.value } })} /></Field>
              ))}
            </div>
            <div>
              <div className="mb-1 text-sm font-medium">Tarif réglementé applicable sur</div>
              <div className="flex flex-wrap gap-2">{Object.entries(LOCATION_TYPES).map(([k, l]) => <label key={k} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={rule.regulated.includes(k)} onChange={() => setRule({ ...rule, regulated: rule.regulated.includes(k) ? rule.regulated.filter((x) => x !== k) : [...rule.regulated, k] })} />{l}</label>)}</div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rule.active} onChange={(e) => setRule({ ...rule, active: e.target.checked })} /> Règle active</label>
            <Button className="w-full" onClick={saveRule}>Enregistrer</Button>
          </div>
        )}
      </Modal>
      <Modal open={!!zone} onClose={() => setZone(null)} title="Nouvelle zone tarifaire">
        {zone && (
          <div className="space-y-3">
            <Field label="Nom"><Input value={zone.name} onChange={(e) => setZone({ ...zone, name: e.target.value })} /></Field>
            <Field label="Départements" hint="Séparés par des virgules : 75, 92, 93"><Input value={zone.departments} onChange={(e) => setZone({ ...zone, departments: e.target.value })} /></Field>
            <Button className="w-full" onClick={async () => (await run(() => api('/admin/zones', { body: { name: zone.name, departments: zone.departments.split(',').map((d) => d.trim()).filter(Boolean), active: true } }))) && setZone(null)}>Créer</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

interface CRule { id: string; scope: string; providerId?: string; companyId?: string; serviceId?: string; rateBps: number; fixedCents: number; effectiveFrom: string; effectiveTo?: string; service?: { name: string }; provider?: { user?: { lastName: string } }; company?: { legalName: string } }

/** ADM-005 : commissions configurables, non rétroactives (REG-028/029). */
export function Commissions() {
  const rules = useApi<CRule[]>('/admin/commission-rules');
  const services = useApi<Svc[]>('/admin/services');
  const [f, setF] = useState({ scope: 'DEFAULT', targetId: '', rate: '15', fixed: '0', from: new Date().toISOString().slice(0, 10) });
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setError(null);
    try {
      await api('/admin/commission-rules', {
        body: {
          scope: f.scope, rateBps: Math.round(Number(f.rate) * 100), fixedCents: cents(f.fixed), effectiveFrom: new Date(f.from).toISOString(),
          ...(f.scope === 'PROVIDER' ? { providerId: f.targetId } : f.scope === 'COMPANY' ? { companyId: f.targetId } : f.scope === 'CATEGORY' ? { serviceId: f.targetId } : {}),
        },
      });
      void rules.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const end = async (id: string) => {
    try {
      await api(`/admin/commission-rules/${id}`, { method: 'PATCH', body: { effectiveTo: new Date().toISOString() } });
      void rules.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const active = (r: CRule) => new Date(r.effectiveFrom) <= new Date() && (!r.effectiveTo || new Date(r.effectiveTo) > new Date());
  return (
    <div className="space-y-4">
      <Alert tone="blue">Priorité : professionnel &gt; entreprise &gt; prestation &gt; défaut. Le taux est figé sur chaque transaction ; une nouvelle règle ne s’applique qu’aux transactions futures.</Alert>
      <Card className="grid items-end gap-3 sm:grid-cols-6">
        <Field label="Portée"><Select value={f.scope} options={{ DEFAULT: 'Défaut', CATEGORY: 'Prestation', COMPANY: 'Entreprise', PROVIDER: 'Professionnel' }} onChange={(e) => setF({ ...f, scope: e.target.value, targetId: '' })} /></Field>
        {f.scope === 'CATEGORY' ? (
          <Field label="Prestation"><Select value={f.targetId} placeholder="Choisir" options={Object.fromEntries((services.data ?? []).map((s) => [s.id, s.name]))} onChange={(e) => setF({ ...f, targetId: e.target.value })} /></Field>
        ) : f.scope !== 'DEFAULT' ? (
          <Field label="Identifiant"><Input value={f.targetId} onChange={(e) => setF({ ...f, targetId: e.target.value })} placeholder="UUID" /></Field>
        ) : <div />}
        <Field label="Taux (%)"><Input value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></Field>
        <Field label="Fixe (€)"><Input value={f.fixed} onChange={(e) => setF({ ...f, fixed: e.target.value })} /></Field>
        <Field label="À partir du"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Button onClick={create}>Créer</Button>
      </Card>
      <Alert>{error}</Alert>
      <Table
        head={['Portée', 'Cible', 'Taux', 'Fixe', 'Du', 'Au', '']}
        rows={(rules.data ?? []).map((r) => [
          r.scope, r.service?.name ?? r.company?.legalName ?? r.provider?.user?.lastName ?? r.providerId ?? r.companyId ?? '—', `${r.rateBps / 100} %`, eur(r.fixedCents), date(r.effectiveFrom), r.effectiveTo ? date(r.effectiveTo) : '—',
          active(r) ? <Button key="e" size="sm" variant="ghost" onClick={() => end(r.id)}>Clore</Button> : <Badge key="b">{new Date(r.effectiveFrom) > new Date() ? 'Programmée' : 'Close'}</Badge>,
        ])}
      />
    </div>
  );
}

/** ADM-008 : paramètres globaux. */
export function Settings() {
  const s = useApi<Record<string, unknown>>('/admin/settings');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (s.data) setDraft(Object.fromEntries(Object.entries(s.data).map(([k, v]) => [k, JSON.stringify(v)])));
  }, [s.data]);
  const save = async () => {
    setError(null);
    setMsg(null);
    try {
      const values = Object.fromEntries(Object.entries(draft).filter(([k, v]) => JSON.stringify(s.data?.[k]) !== v).map(([k, v]) => [k, JSON.parse(v)]));
      await api('/admin/settings', { method: 'PATCH', body: { values } });
      setMsg(`${Object.keys(values).length} paramètre(s) mis à jour`);
      void s.reload();
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Valeur JSON invalide' : (e as Error).message);
    }
  };
  return (
    <div className="space-y-3">
      <Card className="grid gap-3 md:grid-cols-2">
        {Object.entries(draft).map(([k, v]) => (
          <Field key={k} label={k}><Input value={v} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="font-mono" /></Field>
        ))}
      </Card>
      <Alert tone="green">{msg}</Alert>
      <Alert>{error}</Alert>
      <Button onClick={save}>Enregistrer les paramètres</Button>
    </div>
  );
}

export function Audit() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const d = useApi<{ items: Array<{ id: string; action: string; entityType: string; entityId?: string; actorId?: string; actorRoles: string[]; ip?: string; createdAt: string; before?: unknown; after?: unknown }>; total: number; page: number; pageSize: number }>(`/admin/audit-logs?page=${page}${entityType ? `&entityType=${entityType}` : ''}`, [page, entityType]);
  const [view, setView] = useState<unknown>(null);
  return (
    <div className="space-y-3">
      <Input className="max-w-xs" placeholder="Filtrer par type d’entité" value={entityType} onChange={(e) => setEntityType(e.target.value)} />
      <Table
        head={['Date', 'Action', 'Entité', 'Acteur', 'IP', '']}
        rows={(d.data?.items ?? []).map((a) => [dateTime(a.createdAt), <code key="a" className="text-xs">{a.action}</code>, `${a.entityType} ${a.entityId?.slice(0, 8) ?? ''}`, `${a.actorRoles.join(',')} ${a.actorId?.slice(0, 8) ?? 'système'}`, a.ip ?? '—', <Button key="v" size="sm" variant="ghost" onClick={() => setView({ before: a.before, after: a.after })}>Détails</Button>])}
      />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</Button>
        <Button size="sm" variant="secondary" disabled={!d.data || page * d.data.pageSize >= d.data.total} onClick={() => setPage(page + 1)}>Suivant</Button>
      </div>
      <Modal open={!!view} onClose={() => setView(null)} title="Détail de l’opération">
        <Textarea readOnly rows={14} className="font-mono text-xs" value={JSON.stringify(view, null, 2)} />
      </Modal>
    </div>
  );
}

export function Users() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const d = useApi<{ items: Array<{ id: string; firstName: string; lastName: string; email?: string; phone: string; roles: string[]; isGuest: boolean; deletedAt?: string; lockedUntil?: string; createdAt: string }>; total: number; page: number; pageSize: number }>(`/admin/users?page=${page}${q.length > 1 ? `&q=${encodeURIComponent(q)}` : ''}`, [page, q]);
  const [error, setError] = useState<string | null>(null);
  const staff = async (id: string, role: 'ADMIN' | 'SUPPORT', grant: boolean) => {
    setError(null);
    try {
      await api(`/admin/users/${id}/staff`, { body: { role, grant } });
      void d.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="space-y-3">
      <Input className="max-w-xs" placeholder="Nom, e-mail, téléphone" value={q} onChange={(e) => setQ(e.target.value)} />
      <Alert>{error}</Alert>
      <Table
        head={['Utilisateur', 'Contact', 'Rôles', 'Statut', 'Inscrit', '']}
        rows={(d.data?.items ?? []).map((u) => [
          `${u.firstName} ${u.lastName}`, <div key="c" className="text-xs">{u.email}<br />{u.phone}</div>, u.roles.join(', '),
          u.deletedAt ? <Badge key="s">Supprimé</Badge> : u.lockedUntil && new Date(u.lockedUntil) > new Date() ? <Badge key="s" tone="red">Verrouillé</Badge> : u.isGuest ? <Badge key="s">Invité</Badge> : <Badge key="s" tone="green">Actif</Badge>,
          date(u.createdAt),
          <div key="a" className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => staff(u.id, 'SUPPORT', !u.roles.includes('SUPPORT'))}>{u.roles.includes('SUPPORT') ? '− Support' : '+ Support'}</Button>
            <Button size="sm" variant="ghost" onClick={() => staff(u.id, 'ADMIN', !u.roles.includes('ADMIN'))}>{u.roles.includes('ADMIN') ? '− Admin' : '+ Admin'}</Button>
          </div>,
        ])}
      />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</Button>
        <Button size="sm" variant="secondary" disabled={!d.data || page * d.data.pageSize >= d.data.total} onClick={() => setPage(page + 1)}>Suivant</Button>
      </div>
    </div>
  );
}
