import Link from 'next/link';
import { ArtCompare, ArtPay, ArtReport, ArtTrack } from '@/components/StepArt';

const SERVICES: Array<[string, string, string]> = [
  ['🔋', 'Batterie', 'Démarrage assisté ou remplacement sur place'],
  ['🛞', 'Pneu crevé', 'Changement de roue, assistance pneumatique'],
  ['🛻', 'Remorquage', 'Vers votre garage, domicile ou l’adresse de votre choix'],
  ['⛽', 'Panne sèche', 'Livraison de carburant là où vous êtes'],
  ['🔒', 'Clés enfermées', 'Ouverture du véhicule sans dégâts'],
  ['⚙️', 'Diagnostic', 'Un professionnel identifie la panne sur place'],
];

const STEPS: Array<[string, string, () => JSX.Element]> = [
  ['Signalez votre panne', 'Position GPS, véhicule et type de panne : moins d’une minute.', ArtReport],
  ['Comparez les dépanneurs', 'Sur la carte, les pros disponibles autour de vous avec leur prix indicatif.', ArtCompare],
  ['Suivez son arrivée', 'Le dépanneur annonce son prix, puis vous le voyez arriver en temps réel.', ArtTrack],
  ['Réglez sur place', 'Directement au dépanneur, en espèces. Aucun frais de service.', ArtPay],
];

const PROS: Array<[string, string, string, string, boolean]> = [
  ['P', 'Paul D.', '8 min', '≈ 85 €', true],
  ['K', 'Karim B.', '14 min', '≈ 95 €', false],
  ['S', 'Sophie L.', '21 min', '≈ 110 €', false],
];

export default function Home() {
  return (
    <div>
      {/* Accroche : texte à gauche, comparaison des dépanneurs à droite */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-50 via-sand-50 to-accent-50 text-brand-900">
        <div className="grain absolute inset-0 opacity-60" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-14 md:grid-cols-[1.25fr,1fr] md:pt-20">
          <div className="space-y-7">
            <h1 className="font-display text-4xl font-extrabold leading-[1.05] md:text-[3.4rem]">
              Votre voiture est en panne ou accidentée&nbsp;?<br />
              <span className="text-accent-500">Towzly</span> arrive.
            </h1>
            <p className="max-w-xl text-lg text-slate-600">
              <strong className="text-brand-800">Un dépannage automobile à portée de main.</strong> Trouvez un professionnel près de vous, comparez les tarifs et suivez son arrivée, gratuitement.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/depannage" className="rounded-full bg-accent-500 px-7 py-4 text-base font-bold text-white shadow-[0_5px_0_0_#c13417] transition hover:-translate-y-0.5 hover:bg-accent-600">Demander un dépannage</Link>
              <Link href="/pro/inscription" className="rounded-full border-2 border-brand-200 bg-white px-7 py-4 text-base font-semibold text-brand-800 transition hover:border-brand-400">Je suis dépanneur</Link>
            </div>
            <p className="text-sm text-slate-500">⚠️ Danger immédiat (voie rapide, blessés) : appelez d’abord le <strong className="text-red-600">112</strong>.</p>
          </div>

          <div className="relative self-center">
            <div className="absolute -right-6 -top-6 h-28 w-28 rotate-12 rounded-3xl bg-accent-200" aria-hidden />
            <div className="relative rotate-[-2deg] rounded-[28px] border border-sand-200 bg-white p-5 text-brand-900 shadow-xl">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                <span>Dépanneurs près de vous</span><span>🔋 Batterie</span>
              </div>
              <ul className="mt-4 space-y-2.5">
                {PROS.map(([i, name, eta, price, best]) => (
                  <li key={name} className={`flex items-center gap-3 rounded-2xl border p-3 ${best ? 'border-accent-300 bg-accent-50' : 'border-sand-200'}`}>
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-700 font-display font-bold text-white">{i}</span>
                    <span className="flex-1">
                      <span className="block font-semibold">{name}</span>
                      <span className="text-xs text-slate-500"><span className="font-semibold text-brand-600">● Disponible</span> · arrivée ~{eta}</span>
                    </span>
                    <span className="font-display text-xl font-extrabold tabular-nums">{price}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center justify-between rounded-2xl bg-brand-50 px-4 py-3 text-sm">
                <span className="text-brand-800">Suivi de l’arrivée en temps réel</span>
                <span className="font-bold text-brand-700">Gratuit</span>
              </div>
            </div>
          </div>
        </div>
        <div className="hazard h-2" aria-hidden />
      </section>

      {/* Parcours en 4 temps, présenté comme une route numérotée */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="font-display text-3xl font-bold">Comment ça marche</h2>
        <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([t, d, Art], i) => (
            <li key={t} className="overflow-hidden rounded-[22px] border border-sand-200 bg-white">
              <div className="relative h-36 p-3"><Art /></div>
              <div className="px-5 pb-5 pt-1">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-500 font-display text-sm font-bold text-white">{i + 1}</span>
                  <span className="font-display text-lg font-bold leading-tight">{t}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-sand-100">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-display text-3xl font-bold">Nos interventions</h2>
            <Link href="/depannage" className="text-sm font-semibold text-accent-600 hover:underline">Commander →</Link>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map(([i, t, d]) => (
              <Link key={t} href="/depannage" className="group flex items-start gap-4 rounded-[22px] border border-sand-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-900/30 hover:shadow-card">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-2xl transition group-hover:bg-accent-100">{i}</span>
                <span>
                  <span className="block font-display text-lg font-bold">{t}</span>
                  <span className="text-sm text-slate-600">{d}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-16 md:grid-cols-3">
        {[
          ['Pros vérifiés', 'Identité, SIRET, assurances et véhicules contrôlés par notre équipe avant toute mission.'],
          ['Prix libre et transparent', 'Une estimation basée sur des prix de référence, puis le prix ferme du dépanneur avant son départ. Tout supplément nécessite votre accord.'],
          ['Gratuit pour vous', 'Aucun frais de service ni commission : vous réglez directement le dépanneur, en espèces.'],
        ].map(([t, d]) => (
          <div key={t} className="rounded-[22px] border border-brand-100 bg-brand-50 p-6 text-brand-900">
            <div className="mb-3 h-1.5 w-10 rounded-full bg-accent-500" />
            <div className="font-display text-xl font-bold">{t}</div>
            <p className="mt-2 text-sm text-slate-600">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
