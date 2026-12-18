'use client';
import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { disconnectRealtime } from '@/lib/realtime';
import { Logo } from './Logo';

export function Header() {
  const { user, has, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const links: Array<[string, string, boolean]> = [
    ['/compte', 'Mon espace', !!user && has('CUSTOMER')],
    ['/pro', 'Espace pro', !!user && has('PROVIDER', 'COMPANY_ADMIN')],
    ['/pro/entreprise', 'Mon entreprise', !!user && has('COMPANY_ADMIN')],
    ['/admin', 'Back-office', !!user && has('ADMIN', 'SUPPORT')],
  ];
  const active = (href: string) => path === href || (href !== '/pro' && path.startsWith(href)) || (href === '/pro' && path.startsWith('/pro') && !path.startsWith('/pro/entreprise'));
  return (
    <header className="sticky top-0 z-[900] bg-brand-950 text-white">
      <div className="hazard h-1.5" aria-hidden />
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" aria-label="Accueil"><Logo light /></Link>
        <button className="rounded-full border border-white/20 px-3 py-1.5 text-sm md:hidden" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>Menu</button>
        <nav className={clsx(open ? 'flex' : 'hidden', 'absolute left-0 right-0 top-full flex-col gap-1 bg-brand-950 p-3 md:static md:flex md:flex-row md:items-center md:bg-transparent md:p-0')}>
          {links.filter((l) => l[2]).map(([href, label]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className={clsx('rounded-full px-3.5 py-2 text-sm font-medium transition', active(href) ? 'bg-white text-brand-950' : 'text-brand-100 hover:bg-white/10')}>
              {label}
            </Link>
          ))}
          {user ? (
            <button
              onClick={async () => { await logout(); disconnectRealtime(); router.push('/'); }}
              className="rounded-full px-3.5 py-2 text-left text-sm text-brand-200 hover:bg-white/10"
            >
              Déconnexion · {user.firstName}
            </button>
          ) : (
            <>
              <Link href="/connexion" className="rounded-full px-3.5 py-2 text-sm font-medium text-brand-100 hover:bg-white/10">Connexion</Link>
              <Link href="/pro/inscription" className="rounded-full px-3.5 py-2 text-sm font-medium text-brand-100 hover:bg-white/10">Devenir partenaire</Link>
            </>
          )}
          <Link href="/depannage" onClick={() => setOpen(false)} className="ml-0 rounded-full bg-accent-500 px-4 py-2 text-sm font-bold text-white shadow-[0_3px_0_0_#c13417] transition hover:bg-accent-600 md:ml-2">
            SOS dépannage
          </Link>
        </nav>
      </div>
    </header>
  );
}
