'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Alert, Button, Card, Field, Input, PasswordInput } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { CodeSent, OtpForm } from '@/components/OtpForm';
import { api, ApiError, SessionUser } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { t, useLang } from '@/lib/i18n';

type Bundle = { accessToken: string; refreshToken: string; user: SessionUser };

function LoginInner() {
  useLang();
  const { setSession } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [needMfa, setNeedMfa] = useState(false);
  const [verify, setVerify] = useState<CodeSent | null>(null);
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
      else if (ae.code === 'PHONE_NOT_VERIFIED') setVerify((ae.details as CodeSent | undefined) ?? {});
      else setError(ae.message);
    } finally {
      setBusy(false);
    }
  };

  if (verify)
    return (
      <Card className="space-y-4">
        <h1 className="text-xl font-bold">{t('Vérifiez votre compte')}</h1>
        <OtpForm sent={verify} askPhone={!verify.phone} onVerified={done} verifyPath="/auth/verify-phone" resendPath="/auth/send-otp" />
      </Card>
    );

  return (
    <Card className="space-y-5">
      <h1 className="text-2xl font-bold">{t('Connexion')}</h1>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('Téléphone ou e-mail')}>
          <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label={t('Mot de passe')}>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        {needMfa && (
          <Field label={t('Code d’authentification (application TOTP)')} hint={t('Comptes administratifs : double authentification obligatoire')}>
            <Input inputMode="numeric" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
          </Field>
        )}
        <Alert>{error}</Alert>
        <Button className="w-full" size="lg" busy={busy}>{t('Se connecter')}</Button>
      </form>
      <div className="flex justify-between text-sm">
        <Link href="/mot-de-passe" className="text-brand-700 hover:underline">{t('Mot de passe oublié ?')}</Link>
        <Link href="/inscription" className="text-brand-700 hover:underline">{t('Créer un compte')}</Link>
      </div>
    </Card>
  );
}

export default function LoginPage() {
  useLang();
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Logo stacked className="mx-auto mb-8 h-auto w-44" />
      <Suspense>
        <LoginInner />
      </Suspense>
    </div>
  );
}
