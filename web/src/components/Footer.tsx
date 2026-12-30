'use client';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { t, useLang } from '@/lib/i18n';

/** Pied de page, dans la langue de l'interface. */
export function Footer() {
  useLang();
  return (
        <footer className="mt-16 border-t border-sand-200 bg-sand-100 text-slate-600">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[1.4fr,1fr,1fr]">
            <div className="space-y-3">
              <Logo />
              <p className="max-w-sm text-sm text-slate-500">{t('Plateforme de mise en relation entre automobilistes et dépanneurs indépendants vérifiés. Prix libre annoncé par le pro, réglé en espèces sur place — 0 € de frais de service.')}</p>
            </div>
            <div className="space-y-2 text-sm">
              <div className="font-display font-semibold text-brand-900">{t('Automobilistes')}</div>
              <Link href="/depannage" className="block hover:text-brand-700">{t('Demander un dépannage')}</Link>
              <Link href="/compte" className="block hover:text-brand-700">{t('Suivre ma demande')}</Link>
              <Link href="/legal/fonctionnement" className="block hover:text-brand-700">{t('Comment ça marche')}</Link>
            </div>
            <div className="space-y-2 text-sm">
              <div className="font-display font-semibold text-brand-900">{t('Informations')}</div>
              <Link href="/pro/inscription" className="block hover:text-brand-700">{t('Devenir partenaire')}</Link>
              <Link href="/legal/cgu" className="block hover:text-brand-700">{t('CGU')}</Link>
              <Link href="/legal/confidentialite" className="block hover:text-brand-700">{t('Confidentialité')}</Link>
              <Link href="/legal/mentions" className="block hover:text-brand-700">{t('Mentions légales')}</Link>
            </div>
          </div>
          <div className="border-t border-sand-200">
            <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-slate-500">
              <span>© {new Date().getFullYear()} Towzly</span>
            </div>
          </div>
        </footer>
  );
}
