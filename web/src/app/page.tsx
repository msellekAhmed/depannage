import Link from 'next/link';

const SERVICES: Array<[string, string, string]> = [
  ['🔋', 'Batterie', 'Démarrage assisté ou remplacement sur place'],
  ['🛞', 'Pneu crevé', 'Changement de roue, assistance pneumatique'],
  ['🛻', 'Remorquage', 'Vers votre garage, domicile ou l’adresse de votre choix'],
  ['⛽', 'Panne sèche', 'Livraison de carburant là où vous êtes'],
  ['🔒', 'Clés enfermées', 'Ouverture du véhicule sans dégâts'],
  ['⚙️', 'Diagnostic', 'Un professionnel identifie la panne sur place'],
];

const STEPS: Array<[string, string]> = [
  ['Signalez', 'Position GPS, véhicule, panne : 1 minute.'],
  ['Estimez', 'Une fourchette de prix s’affiche avant de confirmer.'],
  ['Choisissez', 'Le dépanneur qui accepte annonce son prix ferme.'],
  ['Réglez', 'En espèces, directement au pro. 0 € de frais.'],
];

export default function Home() {
  return (
    <div>
      {/* Bandeau d'accroche asymétrique : texte à gauche, « ticket » d'estimation à droite */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-50 via-sand-50 to-accent-50 text-brand-900">
        <div className="grain absolute inset-0 opacity-60" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-14 md:grid-cols-[1.25fr,1fr] md:pt-20">
          <div className="space-y-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent-200 bg-white/70 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-accent-600">
              <span className="h-2 w-2 animate-pulse rounded-full bg-accent-400" /> Lancement · 0 € de frais de service
            </span>
            <h1 className="font-display text-5xl font-extrabold leading-[1.02] md:text-6xl">
              Coincé sur la route ?<br />
              <span className="text-accent-500">Un pro du coin</span> arrive.
            </h1>
            <p className="max-w-xl text-lg text-slate-600">
              Des dépanneurs indépendants vérifiés, une estimation claire avant de commander, le prix annoncé par le pro avant son départ — et vous le réglez <strong className="text-brand-800">en espèces, sur place</strong>.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/depannage" className="rounded-full bg-accent-500 px-7 py-4 text-base font-bold text-white shadow-[0_5px_0_0_#c13417] transition hover:-translate-y-0.5 hover:bg-accent-600">Demander un dépannage</Link>
              <Link href="/pro/inscription" className="rounded-full border-2 border-brand-200 bg-white px-7 py-4 text-base font-semibold text-brand-800 transition hover:border-brand-400">Je suis dépanneur</Link>
            </div>
            <p className="text-sm text-slate-500">⚠️ Danger immédiat (voie rapide, blessés) : appelez d’abord le <strong className="text-red-600">112</strong>.</p>
          </div>

          <div className="relative self-center">
            <div className="absolute -right-6 -top-6 h-28 w-28 rotate-12 rounded-3xl bg-accent-200" aria-hidden />
            <div className="ticket relative rotate-[-2deg] rounded-[28px] border border-sand-200 bg-white p-6 text-brand-900 shadow-xl">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                <span>Estimation</span><span>🔋 Batterie · Paris 11e</span>
              </div>
              <div className="mt-3 font-display text-5xl font-extrabold tabular-nums">75 € <span className="text-sand-400">–</span> 105 €</div>
              <div className="mt-4 h-2 rounded-full bg-sand-200"><div className="ml-[22%] h-2 w-[56%] rounded-full bg-accent-500" /></div>
              <div className="my-5 border-t-2 border-dashed border-sand-300" />
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500">Prix annoncé par Paul · arrivée ~12 min</div>
                  <div className="font-display text-3xl font-bold">88,00 €</div>
                </div>
                <span className="rounded-full bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-700">💶 Espèces</span>
              </div>
            </div>
          </div>
        </div>
        <div className="hazard h-2" aria-hidden />
      </section>

      {/* Parcours en 4 temps, présenté comme une route numérotée */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="font-display text-3xl font-bold">Comment ça marche</h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-4">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="relative border-t-4 border-brand-200 pt-5">
              <span className="absolute -top-4 left-0 flex h-8 w-8 items-center justify-center rounded-full bg-accent-500 font-display text-sm font-bold text-white">{i + 1}</span>
              <div className="font-display text-xl font-bold">{t}</div>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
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
          ['Zéro frais, espèces', 'Pendant le lancement, aucune commission ni frais de service : vous réglez directement le dépanneur.'],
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
