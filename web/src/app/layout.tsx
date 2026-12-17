import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { AuthProvider } from '@/lib/auth';
import './globals.css';

export const metadata: Metadata = {
  title: 'Dépannage Express — Dépannage automobile à la demande',
  description: 'Trouvez en quelques minutes un dépanneur disponible près de vous. Prix affiché avant confirmation, suivi en temps réel, paiement sécurisé.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#1f45d1' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="flex min-h-screen flex-col">
        <AuthProvider>
          <Header />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-200 bg-white">
            <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-xs text-slate-500">
              <span>© {new Date().getFullYear()} Dépannage Express — plateforme de mise en relation</span>
              <Link href="/legal/cgu">CGU</Link>
              <Link href="/legal/confidentialite">Confidentialité</Link>
              <Link href="/legal/mentions">Mentions légales</Link>
              <Link href="/legal/fonctionnement">Fonctionnement de la plateforme</Link>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
