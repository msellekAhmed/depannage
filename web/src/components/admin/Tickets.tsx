'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { TICKET_STATUS } from '@/lib/labels';
import { useRealtime } from '@/lib/realtime';
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table, Textarea } from '../ui';
import { Paged, Pager } from './Pager';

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
