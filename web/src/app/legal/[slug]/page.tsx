import { notFound } from 'next/navigation';

const PAGES: Record<string, { title: string; body: string[] }> = {
  cgu: {
    title: 'Conditions générales d’utilisation',
    body: [
      'La plateforme met en relation des automobilistes avec des professionnels indépendants du dépannage. Elle n’exécute pas elle-même les prestations de dépannage.',
      'Le prix maximum TTC est affiché avant confirmation. Toute modification (pièce, panne différente) fait l’objet d’un nouveau devis soumis à l’accord préalable du client.',
      'Annulation : gratuite tant que le professionnel n’est pas en route ; des frais forfaitaires peuvent s’appliquer ensuite, communiqués avant confirmation de l’annulation.',
      'Le paiement est encaissé par un prestataire de paiement agréé pour le compte du professionnel ; la plateforme perçoit une commission. Les factures sont émises au nom du professionnel (mandat de facturation).',
      'Document à faire valider par un juriste avant mise en production.',
    ],
  },
  confidentialite: {
    title: 'Politique de confidentialité',
    body: [
      'Données traitées : identité, téléphone, e-mail, véhicule, localisation de l’intervention, photos, échanges, paiements (via le prestataire, sans stockage des données de carte).',
      'La position du dépanneur n’est partagée avec le client que pendant la mission ; les historiques de position sont purgés après la durée de conservation paramétrée (30 jours par défaut).',
      'Les justificatifs professionnels sont accessibles uniquement à l’équipe de vérification. Les coordonnées bancaires sont chiffrées.',
      'Vous disposez de droits d’accès, de rectification, d’effacement et de portabilité. La suppression du compte anonymise vos données, sous réserve des obligations légales de conservation (facturation).',
      'Document à faire valider par le DPO / un juriste avant mise en production.',
    ],
  },
  mentions: { title: 'Mentions légales', body: ['Éditeur : [Raison sociale], [adresse], SIRET [à compléter].', 'Hébergeur : [à compléter].'] },
  fonctionnement: {
    title: 'Fonctionnement de la plateforme',
    body: [
      'Classement des professionnels : la demande est proposée successivement aux professionnels disponibles, vérifiés et compatibles, selon un score combinant le temps d’arrivée estimé, la note, la fiabilité (taux d’acceptation et d’annulation) et le prix.',
      'Aucun professionnel ne peut acheter un meilleur positionnement.',
      'Avis : un avis ne peut être déposé qu’une seule fois, par le client, après une intervention payée.',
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
