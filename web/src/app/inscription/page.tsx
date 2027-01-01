'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CountrySelect } from '@/components/CountrySelect';
import { CodeSent, OtpForm } from '@/components/OtpForm';
import { CountryNotice } from '@/components/CountryNotice';
import { Alert, Button, Card, Field, Input, PasswordInput } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCountry } from '@/lib/country';
import { t, useLang } from '@/lib/i18n';

export default function RegisterPage() {
  useLang();
  const { setSession } = useAuth();
  const router = useRouter();
  const { country, hint } = useCountry();
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', email: '', city: '', password: '', acceptTerms: false, acceptPrivacy: false });
  const [otp, setOtp] = useState<(CodeSent & { phone: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<CodeSent & { phone: string }>('/auth/register', { body: f });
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
        <h1 className="text-2xl font-bold">{otp ? (otp.channel === 'sms' ? t('Vérification du téléphone') : t('Vérification de votre e-mail')) : t('Créer mon compte')}</h1>
        {otp ? (
          <>
            <OtpForm phone={otp.phone} sent={otp} verifyPath="/auth/verify-phone" resendPath="/auth/send-otp" onVerified={(b) => { setSession(b); router.push('/depannage'); }} />
          </>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Prénom')}><Input value={f.firstName} onChange={set('firstName')} required /></Field>
              <Field label={t('Nom')}><Input value={f.lastName} onChange={set('lastName')} required /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Pays')}><CountrySelect wide /></Field>
              <Field label={t('Ville')}><Input value={f.city} onChange={set('city')} autoComplete="address-level2" maxLength={120} required /></Field>
            </div>
            <CountryNotice />
            <Field label={t('Téléphone mobile{v}', { v: country ? ` (${country.phonePrefix})` : '' })}><Input type="tel" value={f.phone} onChange={set('phone')} placeholder={hint.phone} required /></Field>
            <Field label="E-mail"><Input type="email" value={f.email} onChange={set('email')} required /></Field>
            <Field label={t('Mot de passe')} hint={t('10 caractères minimum, avec majuscule, minuscule et chiffre')}><PasswordInput value={f.password} onChange={set('password')} autoComplete="new-password" required /></Field>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.acceptTerms} onChange={set('acceptTerms')} required />{' '}{t('J’accepte les')}{' '}<Link href="/legal/cgu" className="text-brand-700 underline">{t('conditions générales d’utilisation')}</Link></label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.acceptPrivacy} onChange={set('acceptPrivacy')} required />{' '}{t('J’ai lu la')}{' '}<Link href="/legal/confidentialite" className="text-brand-700 underline">{t('politique de confidentialité')}</Link></label>
            <Alert>{error}</Alert>
            <Button className="w-full" size="lg" busy={busy}>{t('Créer mon compte')}</Button>
            <p className="text-center text-sm text-slate-600">{t('Déjà inscrit ?')}{' '}<Link href="/connexion" className="text-brand-700 hover:underline">{t('Se connecter')}</Link></p>
          </form>
        )}
      </Card>
    </div>
  );
}
