'use client';
import { useRouter } from 'next/navigation';
import { ReactNode, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { Spinner } from './ui';
import { t, useLang } from '@/lib/i18n';

/** Protège une page côté client (l'autorisation réelle est appliquée par l'API). */
export function Guard({ roles, children }: { roles?: string[]; children: ReactNode }) {
  useLang();
  const { user, ready } = useAuth();
  const router = useRouter();
  const allowed = !!user && (!roles || user.roles.some((r) => roles.includes(r)));
  useEffect(() => {
    if (ready && !user) router.replace(`/connexion?next=${encodeURIComponent(window.location.pathname)}`);
  }, [ready, user, router]);
  if (!ready || !user) return <Spinner />;
  if (!allowed) return <div className="mx-auto max-w-md p-10 text-center text-slate-600">{t('Accès réservé.')}</div>;
  return <>{children}</>;
}
