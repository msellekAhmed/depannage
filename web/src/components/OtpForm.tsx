'use client';
import { useState } from 'react';
import { api, SessionUser } from '@/lib/api';
import { Alert, Button, Field, Input } from './ui';
import { t, useLang } from '@/lib/i18n';

type Bundle = { accessToken: string; refreshToken: string; user: SessionUser };

/** Réponse de l'API après l'envoi d'un code (inscription, invité, connexion d'un compte non vérifié). */
export type CodeSent = { phone?: string; channel?: 'email' | 'sms'; sentTo?: string; devCode?: string };

/** Où le code a été envoyé, en clair pour l'utilisateur. */
export function codeSentText(s?: CodeSent | null) {
  const email = (s?.channel ?? 'email') === 'email';
  if (s?.sentTo) return t('Un code à 6 chiffres a été envoyé {v} {sentTo}.', { v: email ? t('par e-mail à') : t('par SMS au'), sentTo: s.sentTo });
  return email ? t('Un code à 6 chiffres a été envoyé à l’adresse e-mail de votre compte.') : t('Un code à 6 chiffres a été envoyé par SMS au numéro de votre compte.');
}

/**
 * Saisie du code de vérification (inscription, commande invité, connexion). Le code est envoyé par e-mail
 * ou par SMS selon la configuration du serveur ; il est toujours rattaché au numéro de téléphone du compte.
 * En développement, le code est renvoyé par l'API.
 */
export function OtpForm({
  phone: initialPhone = '', askPhone, sent: initialSent, devCode, verifyPath, resendPath, resendBody, onVerified,
}: {
  phone?: string;
  askPhone?: boolean;
  sent?: CodeSent | null;
  devCode?: string;
  verifyPath: string;
  resendPath: string;
  resendBody?: Record<string, unknown>;
  onVerified: (b: Bundle) => void;
}) {
  useLang();
  const [phone, setPhone] = useState(initialPhone || initialSent?.phone || '');
  const [code, setCode] = useState('');
  const [info, setInfo] = useState<CodeSent | null | undefined>(initialSent);
  const [hint, setHint] = useState(devCode ?? initialSent?.devCode);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const email = (info?.channel ?? 'email') === 'email';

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
      const r = await api<CodeSent>(resendPath, { body: { phone, ...resendBody } });
      setInfo((i) => ({ ...i, ...r }));
      setHint(r.devCode);
      setResent(true);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <form onSubmit={verify} className="space-y-4" data-testid="otp-form">
      <p className="text-sm text-slate-600" data-testid="otp-sent">
        {codeSentText(info)}
        {email && <>{' '}{t('Pensez à regarder dans vos courriers indésirables.')}</>}
      </p>
      {askPhone && (
        <Field label={t('Téléphone du compte')}>
          <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </Field>
      )}
      <Field label={email ? t('Code reçu par e-mail') : t('Code reçu par SMS')} hint={t('Code à 6 chiffres, valable 5 minutes')}>
        <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required className="text-center text-2xl tracking-[0.5em]" />
      </Field>
      {hint && <Alert tone="blue">{t('Mode développement — code :')}{' '}<strong>{hint}</strong></Alert>}
      {resent && !hint && <Alert tone="green">{t('Nouveau code envoyé.')}</Alert>}
      <Alert>{error}</Alert>
      <Button className="w-full" size="lg" busy={busy} disabled={code.length !== 6}>{t('Valider')}</Button>
      <button type="button" onClick={resend} className="w-full text-center text-sm text-brand-700 hover:underline">{t('Renvoyer un code')}</button>
    </form>
  );
}
