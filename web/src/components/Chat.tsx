'use client';
import clsx from 'clsx';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { time } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { Button, Input } from './ui';
import { t, useLang, tServer } from '@/lib/i18n';

interface Msg { id: string; body: string; kind: string; createdAt: string; senderId: string | null; sender?: { firstName: string } }

/** Messagerie client ⇄ dépanneur avec messages prédéfinis (CLI-007/DEP-006). */
export function Chat({ requestId, enabled, presets }: { requestId: string; enabled: boolean; presets: string[] }) {
  useLang();
  const { user } = useAuth();
  const msgs = useApi<Msg[]>(`/requests/${requestId}/messages`);
  const all = useApi<Array<{ code: string; text: string }>>('/catalog/preset-messages');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  useRealtime({ 'message:new': (m: Msg & { requestId: string }) => m.requestId === requestId && msgs.setData((d) => (d?.some((x) => x.id === m.id) ? d : [...(d ?? []), m])) }, { requestId });

  const send = async (body: { presetCode?: string; body?: string }) => {
    setError(null);
    try {
      const m = await api<Msg>(`/requests/${requestId}/messages`, { body });
      msgs.setData((d) => (d?.some((x) => x.id === m.id) ? d : [...(d ?? []), m]));
      setText('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3">
        {!msgs.data?.length && <div className="text-center text-sm text-slate-500">{t('Aucun message')}</div>}
        {msgs.data?.map((m) => (
          <div key={m.id} className={clsx('flex', m.senderId === user?.id ? 'justify-end' : m.kind === 'SYSTEM' ? 'justify-center' : 'justify-start')}>
            <div className={clsx('max-w-[80%] rounded-2xl px-3 py-2 text-sm', m.senderId === user?.id ? 'bg-brand-600 text-white' : m.kind === 'SYSTEM' ? 'bg-slate-200 text-xs text-slate-600' : 'bg-white shadow-sm')}>
              {tServer(m.body)}
              <div className="mt-0.5 text-[10px] opacity-70">{time(m.createdAt)}</div>
            </div>
          </div>
        ))}
      </div>
      {enabled ? (
        <>
          <div className="flex flex-wrap gap-1">
            {all.data?.filter((p) => presets.includes(p.code)).map((p) => (
              <button key={p.code} onClick={() => send({ presetCode: p.code })} className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs hover:bg-slate-50">{tServer(p.text)}</button>
            ))}
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send({ body: text }); }}>
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Votre message…')} maxLength={1000} />
            <Button>{t('Envoyer')}</Button>
          </form>
          {error && <div className="text-xs text-red-600">{error}</div>}
        </>
      ) : (
        <div className="text-xs text-slate-500">{t('La messagerie est disponible pendant l’intervention.')}</div>
      )}
    </div>
  );
}
