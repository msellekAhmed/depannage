'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, dateTime, eur } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { TICKET_STATUS } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { Alert, Badge, Button, Card, Field, Input, Modal, MoneyBadge, Select, Stat, Table, Tabs, Textarea } from '../ui';
import { Paged, Pager } from './Pager';

interface Payment { id: string; requestId: string; amountCents: number; refundedCents: number; status: string; paidAt?: string; createdAt: string; gatewayFeeCents?: number; applicationFeeCents?: number; purpose?: string; request: { reference: string } }

/** ADM-006 : paiements, remboursements, reversements, commissions, rapprochement. */
export function Finance() {
  const [tab, setTab] = useState('payments');
  const [page, setPage] = useState(1);
  const path = { payments: '/admin/payments', refunds: '/admin/refunds', payouts: '/admin/payouts', commissions: '/admin/commissions' }[tab];
  const d = useApi<Paged<Record<string, unknown>>>(path ? `${path}?page=${page}` : null, [path, page]);
  const [refund, setRefund] = useState<Payment | null>(null);
  return (
    <div className="space-y-4">
      <Tabs tabs={[['payments', 'Paiements'], ['refunds', 'Remboursements'], ['payouts', 'Reversements'], ['commissions', 'Commissions'], ['reconciliation', 'Rapprochement'], ['webhooks', 'Notifications PSP']]} value={tab} onChange={(t) => { setTab(t); setPage(1); }} />
      {tab === 'payments' && (
        <Table
          head={['Demande', 'Montant', 'Remboursé', 'Statut', 'Payé le', 'Frais PSP', '']}
          rows={((d.data?.items ?? []) as unknown as Payment[]).map((p) => [
            <Link key="r" href={`/admin/demandes/${p.requestId}`} className="text-brand-700 hover:underline">{p.request.reference}</Link>, eur(p.amountCents), eur(p.refundedCents), <MoneyBadge key="s" status={p.status} />,
            p.paidAt ? dateTime(p.paidAt) : '—', p.gatewayFeeCents != null ? eur(p.gatewayFeeCents) : '—',
            ['SUCCEEDED', 'PARTIALLY_REFUNDED'].includes(p.status) ? <Button key="b" size="sm" variant="secondary" onClick={() => setRefund(p)}>Rembourser</Button> : null,
          ])}
        />
      )}
      {tab === 'refunds' && (
        <Table head={['Date', 'Montant', 'Motif', 'Statut']} rows={(d.data?.items ?? []).map((r) => [dateTime(r.createdAt as string), eur(r.amountCents as number), r.reason as string, <MoneyBadge key="s" status={r.status as string} />])} />
      )}
      {tab === 'payouts' && (
        <Table head={['Date', 'Bénéficiaire', 'Montant', 'Statut', 'Versé le']} rows={(d.data?.items ?? []).map((p) => [dateTime(p.createdAt as string), (p.companyId ? `Entreprise ${(p.companyId as string).slice(0, 8)}` : `Pro ${((p.providerId as string) ?? '').slice(0, 8)}`), eur(p.amountCents as number), <MoneyBadge key="s" status={p.status as string} />, p.paidAt ? date(p.paidAt as string) : '—'])} />
      )}
      {tab === 'commissions' && (
        <Table head={['Date', 'Demande', 'Base HT', 'Taux', 'Commission HT', 'Annulée', 'Statut']} rows={(d.data?.items ?? []).map((c) => [dateTime(c.createdAt as string), (c.request as { reference: string })?.reference, eur(c.baseCents as number), `${(c.rateBps as number) / 100} %`, eur(c.amountCents as number), eur(c.reversedCents as number), <MoneyBadge key="s" status={c.status as string} />])} />
      )}
      {path && <Pager data={d.data} onPage={setPage} />}
      {tab === 'reconciliation' && <Reconciliation />}
      {tab === 'webhooks' && <Webhooks />}
      <RefundModal payment={refund} onClose={() => setRefund(null)} onDone={() => void d.reload()} />
    </div>
  );
}

function RefundModal({ payment, onClose, onDone }: { payment: Payment | null; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!payment) return null;
  const max = payment.amountCents - payment.refundedCents;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/payments/${payment.id}/refunds`, { body: { amountCents: Math.round(Number(amount.replace(',', '.')) * 100), reason } });
      onClose();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Remboursement — ${payment.request.reference}`}>
      <div className="space-y-3">
        <p className="text-sm">Remboursable : <strong>{eur(max)}</strong>. La commission et le reversement au professionnel sont régularisés au prorata ; un avoir est émis.</p>
        <Field label="Montant (€)"><Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={(max / 100).toFixed(2)} /></Field>
        <Field label="Motif"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Alert>{error}</Alert>
        <Button variant="danger" className="w-full" busy={busy} onClick={submit} disabled={!amount || reason.length < 3}>Rembourser</Button>
      </div>
    </Modal>
  );
}

function Reconciliation() {
  const { data } = useApi<{ count: number; totals: { collected: number; refunded: number; payouts: number; platformNet: number; gatewayFees: number }; anomalies: Array<Record<string, unknown>> }>('/admin/reconciliation');
  if (!data) return null;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-5">
        <Stat label="Encaissé" value={eur(data.totals.collected)} hint={`${data.count} paiements`} />
        <Stat label="Remboursé" value={eur(data.totals.refunded)} />
        <Stat label="Reversé aux pros" value={eur(data.totals.payouts)} />
        <Stat label="Frais PSP" value={eur(data.totals.gatewayFees)} />
        <Stat label="Net plateforme" value={eur(data.totals.platformNet)} />
      </div>
      {data.anomalies.length ? <Alert tone="amber">{data.anomalies.length} anomalie(s) : <pre className="mt-2 whitespace-pre-wrap text-xs">{JSON.stringify(data.anomalies, null, 2)}</pre></Alert> : <Alert tone="green">Aucune anomalie de rapprochement sur la période.</Alert>}
    </div>
  );
}

function Webhooks() {
  const { data } = useApi<Array<{ id: string; type: string; createdAt: string; processedAt?: string; error?: string }>>('/admin/webhook-events');
  return <Table head={['Reçu', 'Type', 'Traité', 'Erreur']} rows={(data ?? []).map((w) => [dateTime(w.createdAt), w.type, w.processedAt ? dateTime(w.processedAt) : <Badge key="p" tone="amber">Non traité</Badge>, w.error ?? '—'])} empty="Aucune notification en erreur" />;
}

interface Ticket { id: string; reference: string; reason: string; description: string; status: string; isIncident: boolean; requestId?: string; decision?: string; createdAt: string; history?: Array<{ id: string; body: string; internal: boolean; createdAt: string }> }

/** ADM-007 : réclamations et incidents. */
export function Tickets() {
  const [status, setStatus] = useState('');
  const [incident, setIncident] = useState('');
  const [page, setPage] = useState(1);
  const d = useApi<Paged<Ticket>>(`/admin/tickets?page=${page}${status ? `&status=${status}` : ''}${incident ? `&incident=${incident}` : ''}`, [page, status, incident]);
  const [view, setView] = useState<Ticket | null>(null);
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [decision, setDecision] = useState('');
  const [error, setError] = useState<string | null>(null);
  useRealtime({ 'ticket:new': () => void d.reload(), 'incident:new': () => void d.reload() });
  const open = async (id: string) => {
    const t = await api<Ticket>(`/support/tickets/${id}`);
    setView(t);
    setDecision(t.decision ?? '');
  };
  const update = async (body: Record<string, unknown>) => {
    if (!view) return;
    setError(null);
    try {
      await api(`/admin/tickets/${view.id}`, { method: 'PATCH', body });
      await open(view.id);
      void d.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const send = async () => {
    if (!view) return;
    await api(`/support/tickets/${view.id}/replies`, { body: { body: reply, internal } });
    setReply('');
    await open(view.id);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Select className="max-w-xs" value={status} placeholder="Tous les statuts" options={TICKET_STATUS} onChange={(e) => setStatus(e.target.value)} />
        <Select className="max-w-xs" value={incident} placeholder="Réclamations et incidents" options={{ true: 'Incidents terrain', false: 'Réclamations' }} onChange={(e) => setIncident(e.target.value)} />
      </div>
      <Table
        head={['Référence', 'Objet', 'Type', 'Demande', 'Statut', 'Créé']}
        rows={(d.data?.items ?? []).map((t) => [
          <button key="r" className="text-brand-700 hover:underline" onClick={() => open(t.id)}>{t.reference}</button>, t.reason, t.isIncident ? <Badge key="i" tone="red">Incident</Badge> : 'Réclamation',
          t.requestId ? <Link key="d" href={`/admin/demandes/${t.requestId}`} className="text-brand-700 hover:underline">Voir</Link> : '—',
          <Badge key="s" tone={['RESOLU', 'CLOS'].includes(t.status) ? 'green' : 'amber'}>{TICKET_STATUS[t.status]}</Badge>, dateTime(t.createdAt),
        ])}
      />
      <Pager data={d.data} onPage={setPage} />
      <Modal open={!!view} onClose={() => setView(null)} title={view ? `${view.reference} — ${view.reason}` : ''}>
        {view && (
          <div className="space-y-3">
            <p className="whitespace-pre-wrap text-sm">{view.description}</p>
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {view.history?.map((h) => <div key={h.id} className={`rounded-lg p-2 text-sm ${h.internal ? 'bg-amber-50' : 'bg-slate-50'}`}><div className="text-xs text-slate-500">{dateTime(h.createdAt)}{h.internal && ' · note interne'}</div>{h.body}</div>)}
            </div>
            <div className="flex gap-2">
              <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Réponse ou note" />
              <Button onClick={send} disabled={!reply.trim()}>Envoyer</Button>
            </div>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Note interne (invisible pour l’utilisateur)</label>
            <Card className="space-y-2 bg-slate-50">
              <Field label="Décision"><Textarea value={decision} onChange={(e) => setDecision(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-2">
                {Object.entries(TICKET_STATUS).filter(([k]) => k !== view.status).map(([k, l]) => (
                  <Button key={k} size="sm" variant={k === 'CLOS' || k === 'RESOLU' ? 'primary' : 'secondary'} onClick={() => update({ status: k, decision: decision || undefined })}>{l}</Button>
                ))}
              </div>
            </Card>
            <Alert>{error}</Alert>
          </div>
        )}
      </Modal>
    </div>
  );
}
