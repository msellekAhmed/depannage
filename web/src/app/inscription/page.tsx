'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CountrySelect } from '@/components/CountrySelect';
import { OtpForm } from '@/components/OtpForm';
import { Alert, Button, Card, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCountry } from '@/lib/country';

export default function RegisterPage() {
  const { setSession } = useAuth();
  const router = useRouter();
  const { country, hint } = useCountry();
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', email: '', password: '', acceptTerms: false, acceptPrivacy: false });
  const [otp, setOtp] = useState<{ phone: string; devCode?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ phone: string; devCode?: string }>('/auth/register', { body: f });
      setOtp(r);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="space-y-5">
        <h1 className="text-2xl font-bold">{otp ? 'Vérification du téléphone' : 'Créer mon compte'}</h1>
        {otp ? (
          <>
            <p className="text-sm text-slate-600">Un code a été envoyé au {otp.phone}.</p>
            <OtpForm phone={otp.phone} devCode={otp.devCode} verifyPath="/auth/verify-phone" resendPath="/auth/send-otp" onVerified={(b) => { setSession(b); router.push('/depannage'); }} />
          </>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prénom"><Input value={f.firstName} onChange={set('firstName')} required /></Field>
              <Field label="Nom"><Input value={f.lastName} onChange={set('lastName')} required /></Field>
            </div>
            <Field label="Pays"><CountrySelect /></Field>
            <Field label={`Téléphone mobile${country ? ` (${country.phonePrefix})` : ''}`}><Input type="tel" value={f.phone} onChange={set('phone')} placeholder={hint.phone} required /></Field>
            <Field label="E-mail"><Input type="email" value={f.email} onChange={set('email')} required /></Field>
            <Field label="Mot de passe" hint="10 caractères minimum, avec majuscule, minuscule et chiffre"><Input type="password" value={f.password} onChange={set('password')} autoComplete="new-password" required /></Field>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.acceptTerms} onChange={set('acceptTerms')} required /> J’accepte les <Link href="/legal/cgu" className="text-brand-700 underline">conditions générales d’utilisation</Link></label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.acceptPrivacy} onChange={set('acceptPrivacy')} required /> J’ai lu la <Link href="/legal/confidentialite" className="text-brand-700 underline">politique de confidentialité</Link></label>
            <Alert>{error}</Alert>
            <Button className="w-full" size="lg" busy={busy}>Créer mon compte</Button>
            <p className="text-center text-sm text-slate-600">Déjà inscrit ? <Link href="/connexion" className="text-brand-700 hover:underline">Se connecter</Link></p>
          </form>
        )}
      </Card>
    </div>
  );
}
