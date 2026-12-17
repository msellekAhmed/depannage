'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { DynamicMap } from '@/components/DynamicMap';
import { Guard } from '@/components/Guard';
import { PriceBreakdown } from '@/components/PriceBreakdown';
import { Alert, Badge, Button, Card, Field, Modal, MoneyBadge, PageHeader, Select, Spinner, StatusBadge, Table, Textarea } from '@/components/ui';
import { api, download } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, eur, km, minutes } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS, LOCATION_TYPES, STATUS } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';

interface R {
  id: string; reference: string; status: string; category: string; lat: number; lng: number; address: string; locationType: string; destAddress?: string; description?: string; dangerReported: boolean; createdAt: string;
  cancellationReason?: string; failureReason?: string; searchRound: number; searchRadiusKm?: number;
  service: { name: string }; vehicle: { brand: string; model: string; plate?: string }; customer: { id: string; firstName: string; lastName: string; phone: string; email?: string };
  offers: Array<{ id: string; status: string; distanceMeters: number; etaSeconds: number; createdAt: string; respondedAt?: string; rejectReason?: string; provider: { id: string; user: { firstName: string; lastName: string } } }>;
  events: Array<{ id: string; type: string; fromStatus?: string; toStatus?: string; actorType: string; payload?: unknown; createdAt: string }>;
  quotes: Array<{ id: string; version: number; kind: string; status: string; reason?: string; subtotalHtCents: number; vatCents: number; totalTtcCents: number; items: Array<{ label: string; totalHtCents: number }> }>;
  payments: Array<{ id: string; amountCents: number; status: string; refundedCents: number; paidAt?: string; refunds: Array<{ id: string; amountCents: number; reason: string }> }>;
  messages: Array<{ id: string; body: string; senderId?: string; createdAt: string }>;
  invoices: Array<{ id: string; number: string; kind: string; totalTtcCents: number }>;
  tickets: Array<{ id: string; reference: string; reason: string; status: string }>;
  commission?: { rateBps: number; amountCents: number; baseCents: number };
  review?: { overall: number; comment?: string };
}

export default function AdminRequest() {
  return <Guard roles={['ADMIN', 'SUPPORT']}><Inner /></Guard>;
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const { has } = useAuth();
  const d = useApi<R>(`/admin/requests/${id}`);
  const [action, setAction] = useState<'cancel' | 'status' | null>(null);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState('FAILED');
  const [error, setError] = useState<string | null>(null);
  useRealtime({ 'request:status': (p: { requestId: string }) => p.requestId === id && void d.reload() }, { requestId: id });
  if (!d.data) return <Spinner />;
  const r = d.data;
  const submit = async () => {
    setError(null);
    try {
      await api(action === 'cancel' ? `/admin/requests/${id}/cancel` : `/admin/requests/${id}/status`, { body: action === 'cancel' ? { reason } : { status, reason } });
      setAction(null);
      setReason('');
      void d.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8">
      <Link href="/admin" className="text-sm text-brand-700">← Back-office</Link>
      <PageHeader
        title={`${CATEGORY_ICONS[r.category]} ${r.reference} — ${r.service.name}`}
        subtitle={<><StatusBadge status={r.status} /> · créée {dateTime(r.createdAt)}{r.dangerReported && <> · <Badge tone="red">Danger signalé</Badge></>}</>}
        actions={has('ADMIN') ? (
          <div className="flex gap-2">
            {!['PAID', 'CANCELLED', 'FAILED'].includes(r.status) && <Button variant="danger" onClick={() => setAction('cancel')}>Annuler la demande</Button>}
            <Button variant="secondary" onClick={() => setAction('status')}>Changer le statut</Button>
          </div>
        ) : undefined}
      />
      <div className="grid gap-5 lg:grid-cols-[1fr,420px]">
        <div className="space-y-5">
          <DynamicMap center={[r.lat, r.lng]} className="h-72" markers={[{ id: 'c', lat: r.lat, lng: r.lng, icon: 'car', label: r.address }]} />
          <Card>
            <h3 className="mb-2 font-semibold">Chronologie</h3>
            <Table head={['Date', 'Événement', 'Statut', 'Acteur']} rows={r.events.map((e) => [dateTime(e.createdAt), <code key="t" className="text-xs">{e.type}</code>, e.toStatus ? `${STATUS[e.fromStatus ?? '']?.label ?? '—'} → ${STATUS[e.toStatus]?.label}` : '—', e.actorType])} />
          </Card>
          <Card>
            <h3 className="mb-2 font-semibold">Sollicitations ({r.offers.length}) · tour {r.searchRound} · rayon {r.searchRadiusKm ?? '—'} km</h3>
            <Table head={['Date', 'Professionnel', 'Distance', 'ETA', 'Réponse']} rows={r.offers.map((o) => [dateTime(o.createdAt), <Link key="p" href={`/admin/pros/${o.provider.id}`} className="text-brand-700 hover:underline">{o.provider.user.firstName} {o.provider.user.lastName}</Link>, km(o.distanceMeters), minutes(o.etaSeconds), `${o.status}${o.rejectReason ? ` (${o.rejectReason})` : ''}`])} empty="Aucune sollicitation" />
          </Card>
          {r.quotes.map((q) => (
            <Card key={q.id}>
              <div className="mb-2 flex items-center gap-2 font-semibold">Devis v{q.version} <Badge>{q.kind}</Badge><Badge tone={q.status === 'ACCEPTED' ? 'green' : q.status === 'PROPOSED' ? 'amber' : 'gray'}>{q.status}</Badge></div>
              {q.reason && <p className="mb-2 text-sm text-slate-600">{q.reason}</p>}
              <PriceBreakdown quote={q} />
            </Card>
          ))}
        </div>
        <aside className="space-y-4">
          <Card className="space-y-1 text-sm">
            <div className="font-semibold">Client</div>
            <div>{r.customer.firstName} {r.customer.lastName} · {r.customer.phone}</div>
            <div>{r.customer.email}</div>
            <div className="pt-2 font-semibold">Lieu</div>
            <div>{r.address} ({LOCATION_TYPES[r.locationType]})</div>
            {r.destAddress && <div>🏁 {r.destAddress}</div>}
            <div>🚗 {r.vehicle.brand} {r.vehicle.model} {r.vehicle.plate}</div>
            {r.description && <div className="text-slate-600">{r.description}</div>}
            {r.cancellationReason && <div className="text-slate-600">Annulation : {r.cancellationReason}</div>}
            {r.failureReason && <div className="text-red-600">Échec : {r.failureReason}</div>}
          </Card>
          <Card className="space-y-2 text-sm">
            <div className="font-semibold">Paiements</div>
            {r.payments.map((p) => <div key={p.id} className="flex justify-between"><span>{eur(p.amountCents)} {p.refundedCents > 0 && `(remb. ${eur(p.refundedCents)})`}</span><MoneyBadge status={p.status} /></div>)}
            {r.commission && <div>Commission : {eur(r.commission.amountCents)} HT ({r.commission.rateBps / 100} % de {eur(r.commission.baseCents)})</div>}
            {r.invoices.map((i) => <button key={i.id} className="block text-brand-700 hover:underline" onClick={() => download(`/invoices/${i.id}/pdf`, `${i.number}.pdf`)}>{i.number} — {eur(i.totalTtcCents)}</button>)}
          </Card>
          <Card className="space-y-2 text-sm">
            <div className="font-semibold">Messages ({r.messages.length})</div>
            <div className="max-h-64 space-y-1 overflow-y-auto">{r.messages.map((m) => <div key={m.id} className="rounded bg-slate-50 p-1.5"><span className="text-xs text-slate-500">{dateTime(m.createdAt)} {m.senderId === r.customer.id ? 'client' : m.senderId ? 'pro' : 'système'}</span><br />{m.body}</div>)}</div>
          </Card>
          {r.tickets.length > 0 && <Card className="text-sm"><div className="font-semibold">Réclamations / incidents</div>{r.tickets.map((t) => <div key={t.id}>{t.reference} — {t.reason} ({t.status})</div>)}</Card>}
          {r.review && <Card className="text-sm"><div className="font-semibold">Avis</div>★ {r.review.overall.toFixed(1)} {r.review.comment}</Card>}
        </aside>
      </div>
      <Modal open={!!action} onClose={() => setAction(null)} title={action === 'cancel' ? 'Annulation administrative' : 'Changement de statut'}>
        <div className="space-y-3">
          {action === 'status' && <Field label="Nouveau statut"><Select value={status} options={{ FAILED: 'Échec', DISPUTED: 'Litige', PAYMENT_PENDING: 'Paiement en attente', PAID: 'Payée (résolution de litige)', CANCELLED: 'Annulée' }} onChange={(e) => setStatus(e.target.value)} /></Field>}
          <Field label="Motif (tracé dans le journal d’audit)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Alert tone="amber">Seules les transitions autorisées par le cycle de vie sont acceptées (ex. : une demande en recherche ne peut pas passer directement à « payée »).</Alert>
          <Alert>{error}</Alert>
          <Button variant="danger" className="w-full" disabled={reason.length < 3} onClick={submit}>Confirmer</Button>
        </div>
      </Modal>
    </div>
  );
}
