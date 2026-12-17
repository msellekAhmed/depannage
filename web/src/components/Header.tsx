'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { disconnectRealtime } from '@/lib/realtime';

export function Header() {
  const { user, has, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const links: Array<[string, string, boolean]> = [
    ['/depannage', 'Demander un dépannage', true],
    ['/compte', 'Mon espace', !!user && has('CUSTOMER')],
    ['/pro', 'Espace pro', !!user && has('PROVIDER', 'COMPANY_ADMIN')],
    ['/pro/entreprise', 'Mon entreprise', !!user && has('COMPANY_ADMIN')],
    ['/admin', 'Back-office', !!user && has('ADMIN', 'SUPPORT')],
  ];
  return (
    <header className="sticky top-0 z-[900] border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-extrabold text-brand-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-500 text-xl">🛻</span>
          Dépannage<span className="text-brand-600">Express</span>
        </Link>
        <button className="rounded-lg p-2 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
        <nav className={`${open ? 'flex' : 'hidden'} absolute left-0 right-0 top-full flex-col gap-1 border-b bg-white p-3 md:static md:flex md:flex-row md:items-center md:border-0 md:bg-transparent md:p-0`}>
          {links.filter((l) => l[2]).map(([href, label]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className={`rounded-lg px-3 py-2 text-sm font-medium ${path.startsWith(href) ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-100'}`}>
              {label}
            </Link>
          ))}
          {user ? (
            <button
              onClick={async () => { await logout(); disconnectRealtime(); router.push('/'); }}
              className="rounded-lg px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-100"
            >
              Déconnexion ({user.firstName})
            </button>
          ) : (
            <>
              <Link href="/connexion" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Connexion</Link>
              <Link href="/pro/inscription" className="rounded-lg px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">Devenir partenaire</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
