import Link from 'next/link';

const SERVICES = [
  ['🔋', 'Batterie', 'Démarrage assisté ou remplacement sur place'],
  ['🛞', 'Pneu crevé', 'Changement de roue ou assistance pneumatique'],
  ['🛻', 'Remorquage', 'Vers votre garage, domicile ou l’adresse de votre choix'],
  ['⛽', 'Panne de carburant', 'Livraison de carburant là où vous êtes'],
  ['🔒', 'Clés enfermées', 'Ouverture du véhicule sans dégâts'],
  ['⚙️', 'Diagnostic', 'Un professionnel identifie la panne sur place'],
];

export default function Home() {
  return (
    <div>
      <section className="bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div className="space-y-6">
            <h1 className="text-4xl font-extrabold leading-tight md:text-5xl">En panne ? Un dépanneur vérifié arrive en quelques minutes.</h1>
            <p className="text-lg text-brand-100">Décrivez votre situation, voyez le prix TTC avant de confirmer, suivez votre dépanneur en temps réel et payez en toute sécurité.</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/depannage" className="rounded-2xl bg-accent-500 px-6 py-4 text-base font-bold text-brand-900 shadow-lg hover:bg-accent-400">Demander un dépannage</Link>
              <Link href="/pro/inscription" className="rounded-2xl border border-white/40 px-6 py-4 text-base font-semibold hover:bg-white/10">Je suis dépanneur</Link>
            </div>
            <p className="text-sm text-brand-100">⚠️ En situation de danger immédiat (voie rapide, accident avec blessés), appelez d’abord le <strong>112</strong>. Sur autoroute, utilisez les bornes d’appel d’urgence.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 self-center">
            {[['1', 'Localisez', 'GPS ou adresse, avec correction sur la carte'], ['2', 'Décrivez', 'Véhicule, panne, photos'], ['3', 'Confirmez', 'Prix TTC affiché avant validation'], ['4', 'Suivez', 'Position et arrivée estimée en direct']].map(([n, t, d]) => (
              <div key={n} className="rounded-2xl bg-white/10 p-5 backdrop-blur">
                <div className="text-3xl font-black text-accent-400">{n}</div>
                <div className="mt-2 font-bold">{t}</div>
                <div className="text-sm text-brand-100">{d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="mb-6 text-2xl font-bold">Nos prestations</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map(([i, t, d]) => (
            <div key={t} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-3xl">{i}</div>
              <div className="mt-2 font-semibold">{t}</div>
              <div className="text-sm text-slate-600">{d}</div>
            </div>
          ))}
        </div>
      </section>
      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 md:grid-cols-3">
          {[
            ['Professionnels vérifiés', 'Identité, SIRET, assurances et véhicules contrôlés avant toute mission.'],
            ['Prix transparent', 'Le prix maximum TTC est affiché avant confirmation. Tout supplément nécessite votre accord.'],
            ['Paiement sécurisé', 'Paiement par carte via un prestataire agréé. Facture disponible immédiatement.'],
          ].map(([t, d]) => (
            <div key={t}>
              <div className="font-bold text-brand-700">{t}</div>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
