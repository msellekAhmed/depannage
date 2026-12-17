'use client';
import { useState } from 'react';
import { api, SessionUser } from '@/lib/api';
import { Alert, Button, Field, Input } from './ui';

type Bundle = { accessToken: string; refreshToken: string; user: SessionUser };

/** Saisie du code SMS (vérification du téléphone, commande invité). En développement, le code est renvoyé par l'API. */
export function OtpForm({
  phone: initialPhone = '', askPhone, devCode, verifyPath, resendPath, resendBody, onVerified,
}: {
  phone?: string;
  askPhone?: boolean;
  devCode?: string;
  verifyPath: string;
  resendPath: string;
  resendBody?: Record<string, unknown>;
  onVerified: (b: Bundle) => void;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const [code, setCode] = useState('');
  const [hint, setHint] = useState(devCode);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onVerified(await api<Bundle>(verifyPath, { body: { phone, code } }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    setError(null);
    try {
      const r = await api<{ devCode?: string }>(resendPath, { body: { phone, ...resendBody } });
      setHint(r.devCode);
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <form onSubmit={verify} className="space-y-4">
      {askPhone && (
        <Field label="Téléphone">
          <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </Field>
      )}
      <Field label="Code reçu par SMS" hint="Code à 6 chiffres, valable 5 minutes">
        <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required className="text-center text-2xl tracking-[0.5em]" />
      </Field>
      {hint && <Alert tone="blue">Mode développement — code : <strong>{hint}</strong></Alert>}
      {sent && !hint && <Alert tone="green">Nouveau code envoyé.</Alert>}
      <Alert>{error}</Alert>
      <Button className="w-full" size="lg" busy={busy} disabled={code.length !== 6}>Valider</Button>
      <button type="button" onClick={resend} className="w-full text-center text-sm text-brand-700 hover:underline">Renvoyer un code</button>
    </form>
  );
}
