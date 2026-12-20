import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { Logo } from '@/components/Logo';
import { AuthProvider } from '@/lib/auth';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Towzly — Dépannage automobile à la demande', template: '%s · Towzly' },
  applicationName: 'Towzly',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  description: 'Trouvez en quelques minutes un dépanneur disponible près de vous. Estimation affichée avant confirmation, prix annoncé par le dépanneur, réglé en espèces sur place, sans frais de service.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="flex min-h-screen flex-col">
        <AuthProvider>
          <Header />
          <main className="flex-1">{children}</main>
          <footer className="mt-16 border-t border-sand-200 bg-sand-100 text-slate-600">
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[1.4fr,1fr,1fr]">
              <div className="space-y-3">
                <Logo />
                <p className="max-w-sm text-sm text-slate-500">Plateforme de mise en relation entre automobilistes et dépanneurs indépendants vérifiés. Prix libre annoncé par le pro, réglé en espèces sur place — 0 € de frais de service.</p>
              </div>
              <div className="space-y-2 text-sm">
                <div className="font-display font-semibold text-brand-900">Automobilistes</div>
                <Link href="/depannage" className="block hover:text-brand-700">Demander un dépannage</Link>
                <Link href="/compte" className="block hover:text-brand-700">Suivre ma demande</Link>
                <Link href="/legal/fonctionnement" className="block hover:text-brand-700">Comment ça marche</Link>
              </div>
              <div className="space-y-2 text-sm">
                <div className="font-display font-semibold text-brand-900">Informations</div>
                <Link href="/pro/inscription" className="block hover:text-brand-700">Devenir partenaire</Link>
                <Link href="/legal/cgu" className="block hover:text-brand-700">CGU</Link>
                <Link href="/legal/confidentialite" className="block hover:text-brand-700">Confidentialité</Link>
                <Link href="/legal/mentions" className="block hover:text-brand-700">Mentions légales</Link>
              </div>
            </div>
            <div className="border-t border-sand-200">
              <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-slate-500">
                <span>© {new Date().getFullYear()} Towzly</span>
                <span>Urgence vitale : 112 · Sur autoroute : bornes d’appel orange</span>
              </div>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
