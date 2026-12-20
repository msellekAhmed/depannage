'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Alert, Button, Card, Field, Input } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { OtpForm } from '@/components/OtpForm';
import { api, ApiError, SessionUser } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';

type Bundle = { accessToken: string; refreshToken: string; user: SessionUser };

function LoginInner() {
  const { setSession } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [needMfa, setNeedMfa] = useState(false);
  const [verifyPhone, setVerifyPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const done = (b: Bundle) => {
    setSession(b);
    router.push(next ?? homeFor(b.user));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      done(await api<Bundle>('/auth/login', { body: { identifier, password, ...(needMfa ? { mfaCode } : {}) } }));
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code === 'MFA_CODE_REQUIRED') setNeedMfa(true);
      else if (ae.code === 'PHONE_NOT_VERIFIED') setVerifyPhone(identifier);
      else setError(ae.message);
    } finally {
      setBusy(false);
    }
  };

  if (verifyPhone)
    return (
      <Card className="space-y-4">
        <h1 className="text-xl font-bold">Vérifiez votre téléphone</h1>
        <p className="text-sm text-slate-600">Un code a été envoyé par SMS au numéro associé à votre compte. Saisissez votre numéro et le code reçu.</p>
        <OtpForm askPhone onVerified={done} verifyPath="/auth/verify-phone" resendPath="/auth/send-otp" />
      </Card>
    );

  return (
    <Card className="space-y-5">
      <h1 className="text-2xl font-bold">Connexion</h1>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Téléphone ou e-mail">
          <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label="Mot de passe">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        {needMfa && (
          <Field label="Code d’authentification (application TOTP)" hint="Comptes administratifs : double authentification obligatoire">
            <Input inputMode="numeric" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
          </Field>
        )}
        <Alert>{error}</Alert>
        <Button className="w-full" size="lg" busy={busy}>Se connecter</Button>
      </form>
      <div className="flex justify-between text-sm">
        <Link href="/mot-de-passe" className="text-brand-700 hover:underline">Mot de passe oublié ?</Link>
        <Link href="/inscription" className="text-brand-700 hover:underline">Créer un compte</Link>
      </div>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Logo stacked className="mx-auto mb-8 h-auto w-44" />
      <Suspense>
        <LoginInner />
      </Suspense>
    </div>
  );
}
