'use client';
import { useState } from 'react';
import { api, openFile } from '@/lib/api';
import { date } from '@/lib/format';
import { DOC_TYPES } from '@/lib/labels';
import { Alert, Button, Card, Field, Input, Modal, MoneyBadge, Table, Textarea } from '../ui';

interface Doc { id: string; type: string; status: string; expiresAt?: string; rejectionReason?: string; createdAt: string; fileId: string }

const ACTIONS: Record<string, Array<[string, string, 'primary' | 'secondary' | 'danger']>> = {
  SOUMIS: [['start_review', 'Commencer la vérification', 'primary']],
  EN_VERIFICATION: [['approve', 'Valider', 'primary'], ['request_complement', 'Demander un complément', 'secondary'], ['reject', 'Refuser', 'danger']],
  COMPLEMENT_REQUIRED: [['reject', 'Refuser', 'danger']],
  APPROUVE: [['suspend', 'Suspendre', 'danger']],
  SUSPENDU: [['reactivate', 'Réactiver', 'primary']],
  EXPIRE: [['reactivate', 'Réactiver', 'primary']],
};

/** Décision de vérification (ADM-002) avec motif tracé. */
export function DecisionBar({ status, path, onDone }: { status: string; path: string; onDone: () => void }) {
  const [pending, setPending] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const act = async (action: string, r?: string) => {
    setError(null);
    try {
      await api(path, { body: { action, reason: r || undefined } });
      setPending(null);
      setReason('');
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {(ACTIONS[status] ?? []).map(([a, l, v]) => (
          <Button key={a} variant={v} onClick={() => (['reject', 'request_complement', 'suspend'].includes(a) ? setPending(a) : act(a))}>{l}</Button>
        ))}
      </div>
      <Alert>{error}</Alert>
      <Modal open={!!pending} onClose={() => setPending(null)} title="Motif (communiqué au professionnel)">
        <div className="space-y-3">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button className="w-full" variant="danger" disabled={reason.length < 3} onClick={() => act(pending!, reason)}>Confirmer</Button>
        </div>
      </Modal>
    </div>
  );
}

export function DocReview({ docs, title, onDone }: { docs: Doc[]; title: string; onDone: () => void }) {
  const [reject, setReject] = useState<Doc | null>(null);
  const [reason, setReason] = useState('');
  const [exp, setExp] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const review = async (d: Doc, status: 'VALID' | 'REJECTED', rejectionReason?: string) => {
    setError(null);
    try {
      await api(`/admin/documents/${d.id}`, { method: 'PATCH', body: { status, rejectionReason, expiresAt: exp[d.id] ? new Date(exp[d.id]).toISOString() : undefined } });
      setReject(null);
      setReason('');
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Card className="space-y-3">
      <h3 className="font-semibold">{title}</h3>
      <Alert>{error}</Alert>
      <Table
        head={['Document', 'Statut', 'Expiration', 'Déposé', 'Actions']}
        rows={docs.map((d) => [
          DOC_TYPES[d.type] ?? d.type,
          <div key="s"><MoneyBadge status={d.status} />{d.rejectionReason && <div className="text-xs text-red-600">{d.rejectionReason}</div>}</div>,
          <Input key="e" type="date" className="w-40" defaultValue={d.expiresAt?.slice(0, 10)} onChange={(e) => setExp({ ...exp, [d.id]: e.target.value })} />,
          date(d.createdAt),
          <div key="a" className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => openFile(d.fileId)}>Voir</Button>
            {d.status !== 'VALID' && <Button size="sm" onClick={() => review(d, 'VALID')}>Valider</Button>}
            {d.status !== 'REJECTED' && <Button size="sm" variant="secondary" onClick={() => setReject(d)}>Refuser</Button>}
          </div>,
        ])}
        empty="Aucun document"
      />
      <Modal open={!!reject} onClose={() => setReject(null)} title="Motif du refus">
        <div className="space-y-3">
          <Field label="Motif"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : document illisible, expiré…" /></Field>
          <Button variant="danger" className="w-full" disabled={reason.length < 3} onClick={() => reject && review(reject, 'REJECTED', reason)}>Refuser le document</Button>
        </div>
      </Modal>
    </Card>
  );
}
