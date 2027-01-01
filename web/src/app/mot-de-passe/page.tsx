'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Card, Field, Input, PasswordInput } from '@/components/ui';
import { api } from '@/lib/api';
import { t, useLang } from '@/lib/i18n';

export default function ForgotPassword() {
  useLang();
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'phone' | 'reset'>('phone');
  const [devCode, setDevCode] = useState<string>();
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [code, setCode] = useState('');
  const [pwd, setPwd] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const r = await api<{ devCode?: string; channel?: 'email' | 'sms' }>('/auth/forgot-password', { body: { phone } });
      setDevCode(r.devCode);
      setChannel(r.channel ?? 'email');
      setStep('reset');
    } catch (err) { setError((err as Error).message); }
  };
  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api('/auth/reset-password', { body: { phone, code, newPassword: pwd } });
      setMsg(t('Mot de passe modifié. Toutes vos sessions ont été déconnectées.'));
      setTimeout(() => router.push('/connexion'), 1500);
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold">{t('Mot de passe oublié')}</h1>
        {step === 'phone' ? (
          <form onSubmit={send} className="space-y-4">
            <Field label={t('Adresse e-mail ou téléphone du compte')}><Input value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="username" required /></Field>
            <Alert>{error}</Alert>
            <Button className="w-full">{t('Recevoir un code')}</Button>
          </form>
        ) : (
          <form onSubmit={reset} className="space-y-4">
            <p className="text-sm text-slate-600">{channel === 'sms' ? t('Si un compte existe, un code vous a été envoyé par SMS.') : t('Si un compte existe, un code vous a été envoyé à son adresse e-mail. Pensez à regarder dans vos courriers indésirables.')}</p>
            {devCode && <Alert tone="blue">{t('Mode développement — code :')}{' '}<strong>{devCode}</strong></Alert>}
            <Field label={channel === 'sms' ? t('Code reçu par SMS') : t('Code reçu par e-mail')}><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required /></Field>
            <Field label={t('Nouveau mot de passe')} hint={t('10 caractères, majuscule, minuscule, chiffre')}><PasswordInput value={pwd} onChange={(e) => setPwd(e.target.value)} required /></Field>
            <Alert>{error}</Alert>
            <Alert tone="green">{msg}</Alert>
            <Button className="w-full">{t('Modifier le mot de passe')}</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
