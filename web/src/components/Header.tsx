'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { disconnectRealtime } from '@/lib/realtime';
import { CountrySelect } from './CountrySelect';
import { Logo } from './Logo';
import { t, useLang } from '@/lib/i18n';

export function Header() {
  useLang();
  const { user, has, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const links: Array<[string, string, boolean]> = [
    ['/compte', t('Mon espace'), !!user && has('CUSTOMER')],
    ['/pro', t('Espace pro'), !!user && has('PROVIDER', 'COMPANY_ADMIN')],
    ['/pro/entreprise', t('Mon entreprise'), !!user && has('COMPANY_ADMIN')],
    ['/admin', 'Back-office', !!user && has('ADMIN', 'SUPPORT')],
  ];
  const active = (href: string) => path === href || (href !== '/pro' && path.startsWith(href)) || (href === '/pro' && path.startsWith('/pro') && !path.startsWith('/pro/entreprise'));
  return (
    <header className="sticky top-0 z-[900] border-b border-sand-200 bg-white/90 text-brand-900 backdrop-blur">
      <div className="hazard h-1.5" aria-hidden />
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" aria-label={t('Accueil')}><Logo /></Link>
        <button className="rounded-full border border-sand-300 px-3 py-1.5 text-sm md:hidden" onClick={() => setOpen(!open)} aria-label={t('Menu')} aria-expanded={open}>{t('Menu')}</button>
        <nav className={clsx(open ? 'flex' : 'hidden', 'absolute start-0 end-0 top-full flex-col gap-1 border-b border-sand-200 bg-white p-3 md:static md:border-0 md:flex md:flex-row md:items-center md:bg-transparent md:p-0')}>
          {links.filter((l) => l[2]).map(([href, label]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className={clsx('rounded-full px-3.5 py-2 text-sm font-medium transition', active(href) ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-sand-100')}>
              {label}
            </Link>
          ))}
          <CountrySelect compact className="self-start md:self-auto" />
          {user ? (
            <button
              onClick={async () => { await logout(); disconnectRealtime(); router.push('/'); }}
              className="rounded-full px-3.5 py-2 text-start text-sm text-slate-600 hover:bg-sand-100"
            >{t('Déconnexion · {firstName}', { firstName: user.firstName })}</button>
          ) : (
            <>
              <Link href="/connexion" className="rounded-full px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-sand-100">{t('Connexion')}</Link>
              <Link href="/pro/inscription" className="rounded-full px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-sand-100">{t('Devenir partenaire')}</Link>
            </>
          )}
          <Link href="/depannage" onClick={() => setOpen(false)} className="ms-0 rounded-full bg-accent-500 px-4 py-2 text-sm font-bold text-white shadow-[0_3px_0_0_#c13417] transition hover:bg-accent-600 md:ms-2">
            {t('SOS dépannage')}
          </Link>
        </nav>
      </div>
    </header>
  );
}
