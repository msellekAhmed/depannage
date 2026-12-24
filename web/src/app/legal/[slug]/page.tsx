import { notFound } from 'next/navigation';

const PAGES: Record<string, { title: string; body: string[] }> = {
  cgu: {
    title: 'Conditions générales d’utilisation',
    body: [
      'La plateforme met en relation des automobilistes avec des professionnels indépendants du dépannage. Elle n’exécute pas elle-même les prestations de dépannage.',
      'Une estimation indicative est affichée avant confirmation, calculée à partir des prix de référence de la plateforme. Le professionnel qui accepte la mission annonce librement son prix ferme TTC avant de se déplacer. Toute modification (pièce, panne différente) fait l’objet d’un nouveau devis soumis à l’accord préalable du client.',
      'Annulation : gratuite à tout moment avant la fin de l’intervention.',
      'Le règlement s’effectue directement entre le client et le professionnel, en espèces, à la fin de l’intervention. La plateforme ne perçoit aucun frais de service ni commission et n’encaisse aucune somme. Le professionnel remet une facture ou un reçu à la demande du client, selon ses obligations légales.',
      'Document à faire valider par un juriste avant mise en production.',
    ],
  },
  confidentialite: {
    title: 'Politique de confidentialité',
    body: [
      'Données traitées : identité, téléphone, e-mail, véhicule, localisation de l’intervention, photos, échanges et montants déclarés à la clôture de l’intervention. Aucune donnée bancaire n’est collectée.',
      'Lorsqu’il est en ligne, la position du dépanneur sert à lui proposer les demandes proches et n’apparaît qu’approximativement (à environ 1 km) sur la carte des dépanneurs ; sa position précise n’est partagée avec le client que pendant la mission. La position n’est jamais collectée hors ligne ni en arrière-plan ; les historiques de position sont purgés après la durée de conservation paramétrée (30 jours par défaut).',
      'Les justificatifs professionnels sont accessibles uniquement à l’équipe de vérification.',
      'Vous disposez de droits d’accès, de rectification, d’effacement et de portabilité. La suppression du compte anonymise vos données, l’historique des interventions étant conservé de façon anonyme.',
      'Document à faire valider par le DPO / un juriste avant mise en production.',
    ],
  },
  mentions: { title: 'Mentions légales', body: ['Éditeur : [Raison sociale], [adresse], SIRET [à compléter].', 'Hébergeur : [à compléter].'] },
  fonctionnement: {
    title: 'Fonctionnement de la plateforme',
    body: [
      'Classement des professionnels : la demande est proposée successivement aux professionnels disponibles, vérifiés et compatibles, selon un score combinant le temps d’arrivée estimé, la note et la fiabilité (taux d’acceptation et d’annulation).',
      'Aucun professionnel ne peut acheter un meilleur positionnement.',
      'Avis : un avis ne peut être déposé qu’une seule fois, par le client, après une intervention terminée.',
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export default function Legal({ params }: { params: { slug: string } }) {
  const p = PAGES[params.slug];
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-2xl font-bold">{p.title}</h1>
      {p.body.map((b, i) => <p key={i} className="text-slate-700">{b}</p>)}
    </div>
  );
}
