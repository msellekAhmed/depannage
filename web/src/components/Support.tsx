'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { TICKET_STATUS } from '@/lib/labels';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal, Textarea } from './ui';
import { t, useLang } from '@/lib/i18n';

interface Ticket { id: string; reference: string; reason: string; description: string; status: string; createdAt: string; decision?: string; history?: Array<{ id: string; body: string; createdAt: string; authorId?: string }> }

/** Réclamations et assistance (§4.12). */
export function SupportPanel({ requestId }: { requestId?: string }) {
  useLang();
  const list = useApi<Ticket[]>('/support/tickets');
  const [open, setOpen] = useState(!!requestId);
  const [view, setView] = useState<Ticket | null>(null);
  const [f, setF] = useState({ reason: '', description: '' });
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setError(null);
    try {
      await api('/support/tickets', { body: { ...f, requestId } });
      setOpen(false);
      setF({ reason: '', description: '' });
      void list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const show = async (id: string) => setView(await api<Ticket>(`/support/tickets/${id}`));
  const send = async () => {
    if (!view) return;
    await api(`/support/tickets/${view.id}/replies`, { body: { body: reply } });
    setReply('');
    await show(view.id);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between">
        <p className="text-sm text-slate-600">{t('Un problème avec une intervention, un prix ou un professionnel ? Notre équipe vous répond.')}</p>
        <Button onClick={() => setOpen(true)}>{t('Nouvelle réclamation')}</Button>
      </div>
      {list.data?.length ? (
        <div className="space-y-2">
          {list.data.map((t) => (
            <Card key={t.id} className="flex cursor-pointer items-center justify-between p-4 hover:bg-slate-50" onClick={() => show(t.id)}>
              <div>
                <div className="font-medium">{t.reason}</div>
                <div className="text-xs text-slate-500">{t.reference} · {dateTime(t.createdAt)}</div>
              </div>
              <Badge tone={t.status === 'RESOLU' || t.status === 'CLOS' ? 'green' : 'amber'}>{TICKET_STATUS[t.status]}</Badge>
            </Card>
          ))}
        </div>
      ) : (
        <Empty>{t('Aucune réclamation')}</Empty>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('Nouvelle réclamation')}>
        <div className="space-y-3">
          <Field label={t('Objet')}><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder={t('Ex. : montant contesté')} /></Field>
          <Field label={t('Description')}><Textarea rows={5} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Alert>{error}</Alert>
          <Button onClick={create} disabled={f.reason.length < 2 || f.description.length < 5}>{t('Envoyer')}</Button>
        </div>
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} title={view ? `${view.reference} — ${view.reason}` : ''}>
        {view && (
          <div className="space-y-3">
            <p className="whitespace-pre-wrap text-sm">{view.description}</p>
            {view.decision && <Alert tone="green">{t('Décision : {decision}', { decision: view.decision })}</Alert>}
            <div className="space-y-2">
              {view.history?.map((h) => (
                <div key={h.id} className="rounded-lg bg-slate-50 p-2 text-sm"><div className="text-xs text-slate-500">{dateTime(h.createdAt)}</div>{h.body}</div>
              ))}
            </div>
            {view.status !== 'CLOS' && (
              <div className="flex gap-2">
                <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('Votre réponse')} />
                <Button onClick={send} disabled={!reply.trim()}>{t('Envoyer')}</Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
