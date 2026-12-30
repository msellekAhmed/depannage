import { notFound } from 'next/navigation';

/** Éditeur : particulier, sans activité commerciale. Ses coordonnées sont communiquées à l'hébergeur
 *  (article 6-III-2 de la loi pour la confiance dans l'économie numérique). Si une société est créée
 *  ou si le service devient payant, remplacer par la raison sociale, l'adresse et l'immatriculation. */
const PUBLISHER = {
  email: 'contact@towzly.com',
};

const UPDATED = '30 décembre 2026';

const PAGES: Record<string, { title: string; body: string[] }> = {
  cgu: {
    title: 'Conditions générales d’utilisation',
    body: [
      `Le service Towzly (site towzly.com et applications mobiles) est édité par un particulier, à titre non commercial (voir les mentions légales). Contact : ${PUBLISHER.email}. En créant un compte, vous acceptez les présentes conditions.`,
      'La plateforme met en relation des automobilistes avec des professionnels indépendants du dépannage. Elle n’exécute pas elle-même les prestations de dépannage : chaque intervention est réalisée sous la seule responsabilité du professionnel, qui reste maître de son organisation et de ses tarifs.',
      'Une estimation indicative est affichée avant confirmation, calculée à partir des prix de référence de la plateforme. Le professionnel qui accepte la mission annonce librement son prix ferme TTC avant de se déplacer. Toute modification (pièce, panne différente) fait l’objet d’un nouveau devis soumis à l’accord préalable du client.',
      'Annulation : gratuite à tout moment avant la fin de l’intervention.',
      'Le règlement s’effectue directement entre le client et le professionnel, en espèces, à la fin de l’intervention. La plateforme ne perçoit aucun frais de service ni commission et n’encaisse aucune somme. Le professionnel remet une facture ou un reçu à la demande du client, selon ses obligations légales.',
      'Les professionnels s’engagent à fournir des informations et justificatifs exacts (identité, numéro d’entreprise, assurances, véhicules) et à respecter la réglementation applicable, notamment sur autoroute. La plateforme peut suspendre un compte en cas de fraude, de comportement dangereux ou de manquement répété.',
      'Chaque utilisateur s’engage à donner des informations exactes, à ne pas publier de contenu illicite ou injurieux dans la messagerie et les avis, et à ne pas détourner le service.',
      'Un litige sur une intervention peut être signalé depuis l’application (rubrique « Assistance » ou « Signaler un problème » pour les professionnels) ; l’équipe examine la demande et peut en informer l’autre partie.',
      'Les présentes conditions sont soumises au droit français, sous réserve des dispositions impératives du pays de résidence du consommateur.',
      `Dernière mise à jour : ${UPDATED}.`,
    ],
  },
  confidentialite: {
    title: 'Politique de confidentialité',
    body: [
      `Responsable du traitement : l’éditeur de Towzly, particulier (voir les mentions légales). Contact pour toute question sur vos données : ${PUBLISHER.email}.`,
      'Données traitées : identité, téléphone, e-mail, pays et ville, véhicule, localisation de l’intervention, photos, messages échangés, avis et montants déclarés à la clôture de l’intervention. Pour les professionnels : informations sur l’entreprise, justificatifs, véhicules d’intervention, zones et position lorsqu’ils sont en ligne. Aucune donnée bancaire n’est collectée.',
      'Finalités et bases légales : créer et gérer votre compte, mettre en relation clients et dépanneurs et assurer le suivi des interventions (exécution du contrat) ; vérifier les professionnels, prévenir la fraude et assurer la sécurité du service (intérêt légitime et obligations légales) ; vous envoyer les codes de vérification et les notifications liées à vos demandes.',
      'Localisation : la position du client est utilisée pour la demande d’intervention. Lorsqu’il est en ligne, la position du dépanneur sert à lui proposer les demandes proches et n’apparaît qu’approximativement (à environ 1 km) sur la carte des dépanneurs ; sa position précise n’est partagée avec le client que pendant la mission. Les historiques de position sont supprimés après 30 jours.',
      'Destinataires : le client et le dépanneur d’une même intervention voient les informations utiles à celle-ci (nom, téléphone, position, véhicule, messages). Les justificatifs professionnels ne sont accessibles qu’à l’équipe de vérification. Nous ne vendons aucune donnée et n’utilisons aucun traceur publicitaire.',
      'Prestataires techniques : OVHcloud (hébergement, en France) ; Brevo (envoi des e-mails et SMS) ; Photon / Komoot (recherche d’adresse) ; OpenFreeMap, CARTO et OpenStreetMap (fonds de carte, qui reçoivent votre adresse IP lors de l’affichage de la carte).',
      'Durées de conservation : les données du compte sont conservées tant que le compte est actif ; les sessions de connexion expirent après 30 jours ; les positions sont supprimées après 30 jours. La suppression du compte, possible à tout moment depuis « Mon espace », anonymise vos données ; l’historique des interventions est conservé de façon anonyme.',
      `Vos droits : accès, rectification, effacement, limitation, opposition et portabilité. Pour les exercer, écrivez à ${PUBLISHER.email}. Vous pouvez aussi saisir l’autorité de protection des données de votre pays (en France, la CNIL — cnil.fr ; au Maroc, la CNDP — cndp.ma).`,
      `Dernière mise à jour : ${UPDATED}.`,
    ],
  },
  mentions: {
    title: 'Mentions légales',
    body: [
      'Éditeur : Towzly est édité par un particulier, à titre non commercial. Conformément à l’article 6-III-2 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique, ses coordonnées ont été communiquées à l’hébergeur.',
      `Contact : ${PUBLISHER.email}.`,
      'Hébergeur : OVH SAS, 2 rue Kellermann, 59100 Roubaix, France — www.ovhcloud.com.',
      'Cartographie : © les contributeurs OpenStreetMap, OpenFreeMap, CARTO.',
    ],
  },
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
