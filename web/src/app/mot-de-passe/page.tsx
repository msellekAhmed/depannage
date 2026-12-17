'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Card, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

export default function ForgotPassword() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'phone' | 'reset'>('phone');
  const [devCode, setDevCode] = useState<string>();
  const [code, setCode] = useState('');
  const [pwd, setPwd] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const r = await api<{ devCode?: string }>('/auth/forgot-password', { body: { phone } });
      setDevCode(r.devCode);
      setStep('reset');
    } catch (err) { setError((err as Error).message); }
  };
  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api('/auth/reset-password', { body: { phone, code, newPassword: pwd } });
      setMsg('Mot de passe modifié. Toutes vos sessions ont été déconnectées.');
      setTimeout(() => router.push('/connexion'), 1500);
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="space-y-4">
        <h1 className="text-2xl font-bold">Mot de passe oublié</h1>
        {step === 'phone' ? (
          <form onSubmit={send} className="space-y-4">
            <Field label="Téléphone du compte"><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
            <Alert>{error}</Alert>
            <Button className="w-full">Recevoir un code</Button>
          </form>
        ) : (
          <form onSubmit={reset} className="space-y-4">
            <p className="text-sm text-slate-600">Si un compte existe pour ce numéro, un code vous a été envoyé.</p>
            {devCode && <Alert tone="blue">Mode développement — code : <strong>{devCode}</strong></Alert>}
            <Field label="Code reçu"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required /></Field>
            <Field label="Nouveau mot de passe" hint="10 caractères, majuscule, minuscule, chiffre"><Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} required /></Field>
            <Alert>{error}</Alert>
            <Alert tone="green">{msg}</Alert>
            <Button className="w-full">Modifier le mot de passe</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
