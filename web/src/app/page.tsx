'use client';
import Image from 'next/image';
import Link from 'next/link';
import { ArtCompare, ArtPay, ArtReport, ArtTrack } from '@/components/StepArt';
import { minutes } from '@/lib/format';
import { t, useLang } from '@/lib/i18n';

/** Interventions : photo (dans /public/images) ou, à défaut, pictogramme. */
const SERVICES: Array<{ icon: string; title: string; text: string; photo?: string; alt?: string }> = [
  { icon: '🔋', title: 'Batterie', text: 'Démarrage assisté ou remplacement sur place', photo: 'batterie', alt: 'Dépanneur branchant des câbles de démarrage sur une voiture' },
  { icon: '🛞', title: 'Pneu crevé', text: 'Changement de roue, assistance pneumatique', photo: 'pneu', alt: 'Dépanneur changeant une roue au bord de la route' },
  { icon: '🛻', title: 'Remorquage', text: 'Vers votre garage, domicile ou l’adresse de votre choix', photo: 'remorquage', alt: 'Voiture chargée sur le plateau d’une dépanneuse' },
  { icon: '⛽', title: 'Panne sèche', text: 'Livraison de carburant là où vous êtes', photo: 'carburant', alt: 'Remplissage du réservoir d’une voiture' },
  { icon: '🔒', title: 'Clés enfermées', text: 'Ouverture du véhicule sans dégâts', photo: 'cles', alt: 'Technicien ouvrant la portière d’une voiture' },
  { icon: '⚙️', title: 'Diagnostic', text: 'Un professionnel identifie la panne sur place', photo: 'diagnostic', alt: 'Technicien branchant une valise de diagnostic sous le capot' },
];

const STEPS: Array<[string, string, () => JSX.Element]> = [
  ['Signalez votre panne', 'Position GPS, véhicule et type de panne : moins d’une minute.', ArtReport],
  ['Comparez les dépanneurs', 'Sur la carte, les pros disponibles autour de vous avec leur prix indicatif.', ArtCompare],
  ['Suivez son arrivée', 'Le dépanneur annonce son prix, puis vous le voyez arriver en temps réel.', ArtTrack],
  ['Réglez sur place', 'Directement au dépanneur, en espèces. Aucun frais de service.', ArtPay],
];

// Exemple de la carte d'accueil : initiale, nom, arrivée (secondes), fourchette de prix
const PROS: Array<[string, string, number, string, boolean]> = [
  ['P', 'Paul D.', 480, '80 € – 95 €', true],
  ['K', 'Karim B.', 840, '90 € – 105 €', false],
  ['S', 'Sophie L.', 1260, '100 € – 120 €', false],
];

export default function Home() {
  useLang();
  return (
    <div>
      {/* Accroche : texte à gauche, photo à droite */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-50 via-sand-50 to-accent-50 text-brand-900">
        <div className="grain absolute inset-0 opacity-60" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-14 md:grid-cols-[1.25fr,1fr] md:pt-20">
          <div className="space-y-7">
            <h1 className="font-display text-4xl font-extrabold leading-[1.05] md:text-[3.4rem]">
              {t('Votre voiture est en panne ou accidentée\u00a0?')}<br />
              <span className="text-accent-500">Towzly</span> {t('arrive.')}
            </h1>
            <p className="max-w-xl text-lg text-slate-600">
              <strong className="text-brand-800">{t('Un dépannage automobile à portée de main.')}</strong>{' '}{t('Trouvez un professionnel près de vous, comparez les tarifs et suivez son arrivée, gratuitement.')}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/depannage" className="rounded-full bg-accent-500 px-7 py-4 text-base font-bold text-white shadow-[0_5px_0_0_#c13417] transition hover:-translate-y-0.5 hover:bg-accent-600">{t('Demander un dépannage')}</Link>
              <Link href="/pro/inscription" className="rounded-full border-2 border-brand-200 bg-white px-7 py-4 text-base font-semibold text-brand-800 transition hover:border-brand-400">{t('Je suis dépanneur')}</Link>
            </div>
          </div>

          <div className="relative self-center">
            <div className="absolute -end-4 -top-4 h-28 w-28 rotate-12 rounded-3xl bg-accent-200" aria-hidden />
            <div className="relative overflow-hidden rounded-[28px] border-4 border-white shadow-xl">
              <Image src="/images/accueil.webp" alt={t('Dépanneur Towzly devant sa dépanneuse, une voiture chargée sur le plateau')} width={1400} height={933} priority sizes="(min-width: 768px) 520px, 100vw" className="h-auto w-full" />
            </div>
            <div className="absolute -bottom-6 start-4 flex items-center gap-3 rounded-2xl border border-sand-200 bg-white p-3 pe-5 shadow-card sm:-start-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-700 font-display font-bold text-white">{PROS[0][0]}</span>
              <span>
                <span className="block text-sm font-semibold">{PROS[0][1]} · <span className="text-brand-600">{t('● Disponible')}</span></span>
                <span className="text-xs text-slate-500">{t('arrivée ~')}{minutes(PROS[0][2])} · <strong className="text-brand-900">{PROS[0][3]}</strong></span>
              </span>
            </div>
          </div>
        </div>
        <div className="hazard h-2" aria-hidden />
      </section>

      {/* Parcours en 4 temps, présenté comme une route numérotée */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="font-display text-3xl font-bold">{t('Comment ça marche')}</h2>
        <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, d, Art], i) => (
            <li key={title} className="overflow-hidden rounded-[22px] border border-sand-200 bg-white">
              <div className="relative h-36 p-3"><Art /></div>
              <div className="px-5 pb-5 pt-1">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-500 font-display text-sm font-bold text-white">{i + 1}</span>
                  <span className="font-display text-lg font-bold leading-tight">{t(title)}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{t(d)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-sand-100">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-display text-3xl font-bold">{t('Nos interventions')}</h2>
            <Link href="/depannage" className="text-sm font-semibold text-accent-600 hover:underline">{t('Commander →')}</Link>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map(({ icon, title, text, photo, alt }) => (
              <Link key={title} href="/depannage" className="group overflow-hidden rounded-[22px] border border-sand-200 bg-white transition hover:-translate-y-0.5 hover:border-brand-900/30 hover:shadow-card">
                <div className="relative aspect-[16/10] overflow-hidden bg-brand-50">
                  {photo
                    ? <Image src={`/images/${photo}.webp`} alt={t(alt ?? title)} fill sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" className="object-cover transition duration-500 group-hover:scale-105" />
                    : <span className="flex h-full items-center justify-center text-6xl" aria-hidden>{icon}</span>}
                </div>
                <div className="p-5">
                  <span className="block font-display text-lg font-bold">{t(title)}</span>
                  <span className="text-sm text-slate-600">{t(text)}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-16 md:grid-cols-3">
        {[
          [t('Pros vérifiés'), t('Identité, SIRET, assurances et véhicules contrôlés par notre équipe avant toute mission.')],
          [t('Prix libre et transparent'), t('Une estimation basée sur des prix de référence, puis le prix ferme du dépanneur avant son départ. Tout supplément nécessite votre accord.')],
          [t('Gratuit pour vous'), t('Aucun frais de service ni commission : vous réglez directement le dépanneur, en espèces.')],
        ].map(([title, d]) => (
          <div key={title} className="rounded-[22px] border border-brand-100 bg-brand-50 p-6 text-brand-900">
            <div className="mb-3 h-1.5 w-10 rounded-full bg-accent-500" />
            <div className="font-display text-xl font-bold">{title}</div>
            <p className="mt-2 text-sm text-slate-600">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
