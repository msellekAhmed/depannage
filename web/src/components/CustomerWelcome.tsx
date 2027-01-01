'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { Modal, StatusBadge } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { CATEGORY_ICONS } from '@/lib/labels';
import { t, tServer, useLang } from '@/lib/i18n';

interface Req { id: string; status: string; category: string; service: { name: string } }

/** Demandes terminées : tout autre statut est une demande en cours, mise en avant. */
const FINISHED = new Set(['COMPLETED', 'CANCELLED', 'FAILED', 'DRAFT']);

const SAFETY_TIPS = [
  'Allumez vos feux de détresse et garez-vous le plus à droite possible.',
  'Enfilez votre gilet jaune avant de sortir, et faites sortir les passagers côté accotement.',
  'Placez le triangle à environ 30 m en amont, si cela ne vous met pas en danger.',
  'Sur autoroute ou voie rapide : attendez derrière la glissière, jamais dans le véhicule.',
  'Blessé, incendie ou danger immédiat : appelez le 112.',
];

const HOW_IT_WORKS: Array<[string, string, string]> = [
  ['📍', 'Signalez votre panne', 'Position, véhicule et type de panne : moins d’une minute.'],
  ['🗺️', 'Choisissez votre dépanneur', 'Les pros disponibles autour de vous, avec leur prix indicatif.'],
  ['🛻', 'Suivez son arrivée', 'Il annonce son prix ferme, vous le voyez arriver, vous réglez sur place.'],
];

/** Accueil de « Mon espace » : bandeau, demande en cours, raccourcis, premiers pas. */
export function CustomerWelcome({ onTab }: { onTab: (tab: string) => void }) {
  useLang();
  const requests = useApi<Req[]>('/requests?scope=all');
  const vehicles = useApi<unknown[]>('/customers/vehicles');
  const [safety, setSafety] = useState(false);
  const all = requests.data ?? [];
  const active = all.filter((r) => !FINISHED.has(r.status));

  const tiles: Array<{ key: string; icon: string; title: string; sub: string; onClick: () => void }> = [
    { key: 'vehicules', icon: '🚗', title: t('Mes véhicules'), sub: vehicles.data ? t('{n} enregistré(s)', { n: vehicles.data.length }) : '…', onClick: () => onTab('vehicules') },
    { key: 'demandes', icon: '🕘', title: t('Mes demandes'), sub: requests.data ? t('{n} au total', { n: all.length }) : '…', onClick: () => onTab('demandes') },
    { key: 'securite', icon: '🦺', title: t('Sécurité'), sub: t('Les bons réflexes'), onClick: () => setSafety(true) },
    { key: 'support', icon: '💬', title: t('Assistance'), sub: t('Une question, un problème ?'), onClick: () => onTab('support') },
  ];

  return (
    <div className="mb-8 space-y-5">
      <section className="relative overflow-hidden rounded-[26px] bg-brand-900 text-white">
        <Image src="/images/accueil.webp" alt="" fill priority sizes="(min-width: 1024px) 1000px, 100vw" className="object-cover object-[70%_center]" />
        <div className="absolute inset-0 bg-gradient-to-r from-brand-900/95 via-brand-900/75 to-brand-900/10" aria-hidden />
        <div className="relative max-w-xl px-6 py-10 sm:px-10 sm:py-14">
          <h2 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">{t('Besoin d’aide sur la route ?')}</h2>
          <p className="mt-3 text-white/85">{t('Un dépanneur près de vous, son prix annoncé avant qu’il parte, réglé sur place.')}</p>
          <Link href="/depannage" data-testid="welcome-order" className="mt-6 inline-flex rounded-full bg-accent-500 px-7 py-3.5 font-bold text-white shadow-[0_5px_0_0_#c13417] transition hover:-translate-y-0.5 hover:bg-accent-600">
            🛻 {t('Demander un dépannage')}
          </Link>
        </div>
      </section>

      {active.map((r) => (
        <Link key={r.id} href={`/demandes/${r.id}`} data-testid="active-request" className="flex items-center gap-4 rounded-[22px] border-2 border-brand-600 bg-brand-50 p-4 transition hover:bg-brand-100">
          <span className="text-3xl" aria-hidden>{CATEGORY_ICONS[r.category] ?? '🚗'}</span>
          <span className="flex-1">
            <span className="block text-xs font-bold uppercase tracking-wide text-brand-700">{t('Demande en cours')}</span>
            <span className="block font-display text-lg font-bold text-brand-900">{tServer(r.service.name)}</span>
            <span className="mt-1 block"><StatusBadge status={r.status} /></span>
          </span>
          <span className="font-bold text-brand-700">{t('Suivre')} →</span>
        </Link>
      ))}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <button key={tile.key} type="button" data-testid={`shortcut-${tile.key}`} onClick={tile.onClick} className="rounded-[20px] border border-sand-200 bg-white p-4 text-start transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-2xl" aria-hidden>{tile.icon}</span>
            <span className="mt-3 block font-display font-bold text-brand-900">{tile.title}</span>
            <span className="block text-sm text-slate-500">{tile.sub}</span>
          </button>
        ))}
      </div>

      {requests.data && all.length === 0 && (
        <section data-testid="how-it-works" className="rounded-[22px] border border-sand-200 bg-white p-6">
          <h2 className="font-display text-xl font-bold">{t('Comment ça marche')}</h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-3">
            {HOW_IT_WORKS.map(([icon, title, text]) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sand-100 text-xl" aria-hidden>{icon}</span>
                <span>
                  <span className="block font-semibold text-brand-900">{t(title)}</span>
                  <span className="text-sm text-slate-600">{t(text)}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <button type="button" onClick={() => setSafety(true)} className="flex w-full items-center gap-3 rounded-[18px] border border-amber-200 bg-amber-50 p-4 text-start text-sm text-amber-900">
        <span className="text-xl" aria-hidden>⚠️</span>
        {t('En panne sur une route rapide : mettez-vous d’abord en sécurité derrière la glissière, gilet jaune sur vous.')}
      </button>

      <Modal open={safety} onClose={() => setSafety(false)} title={t('Les bons réflexes en cas de panne')}>
        <ol className="space-y-3">
          {SAFETY_TIPS.map((tip, i) => (
            <li key={tip} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-500 text-xs font-bold text-white">{i + 1}</span>
              <span className="text-slate-700">{t(tip)}</span>
            </li>
          ))}
        </ol>
        <a href="tel:112" className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border-2 border-red-200 py-3 font-semibold text-red-700 hover:bg-red-50">📞 {t('Appeler le 112')}</a>
      </Modal>
    </div>
  );
}
