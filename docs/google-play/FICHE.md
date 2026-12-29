# Fiche Google Play — Towzly

Tout ce qu'il faut pour remplir la Play Console (play.google.com/console), dans l'ordre des menus.
Les textes sont prêts à copier-coller. Les images sont dans ce dossier.

## À régler avant d'envoyer l'application à Google

1. **Pages légales incomplètes (bloquant).** Sur towzly.com, la politique de confidentialité affiche encore « Document à faire valider par le DPO / un juriste avant mise en production », et les mentions légales affichent « [Raison sociale], [adresse], SIRET [à compléter] ». Google refuse une politique de confidentialité qui n'identifie pas l'éditeur ou qui donne l'impression d'un brouillon. Il faut y mettre au minimum :
   - le nom de l'éditeur (vous ou votre société), son adresse et un e-mail de contact ;
   - l'hébergeur : le nom et l'adresse de l'entité OVHcloud qui figure sur votre contrat ou vos factures.
2. **Adresse e-mail de contact.** La Play Console exige un e-mail public (par exemple contact@towzly.com). Elle doit exister et être lue.
3. **Comptes de test pour l'examen par Google** (voir la partie « Accès à l'application »).
4. **Test fermé obligatoire.** Pour un compte développeur **personnel** créé après novembre 2023, Google exige un test fermé avec **au moins 12 testeurs pendant 14 jours** avant de pouvoir publier en production. Ce n'est pas exigé pour un compte **organisation** (société avec numéro D-U-N-S).
5. **Fichier à envoyer.** C'est le fichier **`.aab`** produit par `bash /opt/depannage/deploy/build-android.sh` (dans `/opt/towzly-android-builds/`), pas l'APK. Il est déjà signé avec votre clé d'importation. Sauvegardez une fois le dossier `/opt/towzly-android` hors du serveur : sans lui, impossible de publier de mise à jour sans passer par une procédure de réinitialisation auprès de Google.
6. **Signature par Google Play.** À la première publication, acceptez « Signature d'application par Google Play » : Google garde la clé de signature finale, votre clé ne sert qu'à l'importation.

## 1. Présentation de l'application (« Fiche principale du Play Store »)

| Champ | Valeur |
|---|---|
| Nom de l'application (30 max) | `Towzly – Dépannage auto` |
| Description courte (80 max) | `Un dépanneur près de vous : comparez les prix, suivez son arrivée en direct.` |
| Description complète (4 000 max) | contenu de [`description-fr.txt`](description-fr.txt) (2 315 caractères) |
| Icône 512 × 512 | [`icone-512.png`](icone-512.png) (même visuel que l'icône de l'application) |
| Image de présentation 1024 × 500 | [`banniere-1024x500.png`](banniere-1024x500.png) |
| Captures téléphone (2 à 8) | les 8 fichiers de [`captures/`](captures), 1080 × 1920, dans l'ordre |
| Vidéo (facultatif) | lien YouTube : voir [`../video/SCENARIO.md`](../video/SCENARIO.md) |

**Version anglaise** (« Ajouter une traduction » → anglais) :
- Nom : `Towzly – Roadside assistance`
- Description courte : `A tow truck near you: compare prices and track its arrival live.`
- Description complète : [`description-en.txt`](description-en.txt)

Les captures sont en français. Pour la fiche anglaise, Google réutilise les captures françaises si vous n'en ajoutez pas d'autres.

**Les 8 captures :**
1. Un dépanneur près de vous : la carte des dépanneurs
2. Signalez votre panne en 1 minute
3. Comparez les prix de chaque dépanneur
4. Prix ferme annoncé avant le départ
5. Suivez son arrivée en temps réel
6. Réglez sur place, puis notez
7. Dépanneurs : recevez des missions
8. 0 % de commission pour les pros

Les captures viennent de la vraie application, avec des données de démonstration : les noms et les missions sont fictifs. Les écrans bruts, sans légende, sont dans [`brut/`](brut).

## 2. Paramètres de la fiche (« Paramètres du Play Store »)

| Champ | Valeur |
|---|---|
| Application ou jeu | Application |
| Catégorie | **Auto et véhicules** |
| Tags | Assistance routière, Voitures, Services |
| E-mail | votre e-mail de contact (voir plus haut) |
| Site web | https://towzly.com |
| Téléphone | facultatif |

## 3. Contenu de l'application (« Règles et programmes » → « Contenu de l'application »)

### Règles de confidentialité
URL : `https://towzly.com/legal/confidentialite` (à compléter d'abord, voir plus haut).

### Accès à l'application
Choisir « Tout ou partie des fonctionnalités sont limitées ». Ajouter deux jeux d'identifiants que vous créez **sur le site de production** :

| Nom | Identifiant | Rôle |
|---|---|---|
| Client de test | un e-mail que vous contrôlez, par exemple `test-client@towzly.com` | client |
| Dépanneur de test | par exemple `test-pro@towzly.com` | dépanneur validé par vous dans le back-office |

Le mot de passe est choisi par vous et ne doit être saisi que dans la Play Console. Ne l'envoyez pas dans le chat. Le dépanneur de test doit avoir une zone d'intervention qui couvre Paris.

Texte d'instructions à coller :
> Towzly connects drivers who have broken down with tow truck professionals in France and Morocco. Log in with the customer account, tap "Demander un dépannage", tap the map to set a location in Paris (or type "Paris" in the address field), choose a breakdown type and a service, then pick the available test provider on the map and send the request. To see the professional side, log in with the provider account on a second device: the request appears, and the provider can accept it with a price and go through the mission steps. Payment happens in cash outside the app; no payment information is collected. Location is only used in the foreground.

Les examinateurs de Google sont souvent aux États-Unis. Sans position en France, ils ne verraient aucun dépanneur. Les instructions leur disent donc de placer la panne à Paris.

### Annonces
Non, l'application ne contient pas d'annonces.

### Classification du contenu (questionnaire IARC)
- Catégorie : « Toutes les autres catégories d'applications ».
- Violence, sexualité, langage grossier, substances, jeux d'argent : **non** à tout.
- Les utilisateurs peuvent-ils interagir ou échanger du contenu ? **Oui** : messages entre client et dépanneur, avis.
- Partage de la position avec d'autres utilisateurs : **oui** (le client voit la position du dépanneur pendant la mission).
- Achats numériques : **non**.

Classification attendue : tous publics (PEGI 3), avec la mention « Interactions entre utilisateurs, partage de la position ».

### Public cible
**18 ans et plus** uniquement. Le service s'adresse à des conducteurs et à des professionnels. L'application n'est pas destinée aux enfants.

### Application d'actualités, application gouvernementale, fonctionnalités financières, santé
Non pour tout. Il n'y a aucun paiement dans l'application : le règlement se fait en espèces sur place.

### Sécurité des données
- Données chiffrées pendant le transfert : **oui** (HTTPS).
- Les utilisateurs peuvent demander la suppression : **oui**, dans l'application (menu → « Supprimer mon compte ») et sur https://towzly.com/compte.
- URL de suppression du compte : `https://towzly.com/compte`
- Partage avec des tiers : **non**. Les prestataires techniques (hébergement OVH, envoi d'e-mails Brevo) ne comptent pas comme un partage, au sens de Google.

Données collectées. Toutes sont **obligatoires** sauf mention contraire. Aucune n'est utilisée pour la publicité.

| Type (Play Console) | Donnée | Utilisation déclarée |
|---|---|---|
| Position → position exacte | lieu de la panne, position GPS du dépanneur en ligne | Fonctionnalités de l'application |
| Infos personnelles → nom | prénom, nom | Fonctionnalités, gestion du compte |
| Infos personnelles → adresse e-mail | e-mail | Gestion du compte, communications (code de vérification) |
| Infos personnelles → numéro de téléphone | téléphone | Fonctionnalités (mise en relation), gestion du compte |
| Infos personnelles → adresse | ville, adresse professionnelle des pros | Fonctionnalités |
| Infos personnelles → autres infos | véhicule (marque, modèle, plaque), numéro d'entreprise des pros | Fonctionnalités |
| Photos et vidéos → photos | photos de la panne (facultatif), justificatifs des pros | Fonctionnalités |
| Fichiers et documents | justificatifs des pros (pièce d'identité, assurance…) | Fonctionnalités, prévention des fraudes |
| Messages → autres messages | messages entre client et dépanneur | Fonctionnalités |
| Activité dans l'appli → autre contenu généré | avis et notes | Fonctionnalités |

Rien d'autre n'est collecté : pas de contacts, de données bancaires, d'identifiant publicitaire, de statistiques ni de rapports de plantage. L'application n'intègre aucun service de mesure d'audience.

### Autorisations
L'application demande la localisation **au premier plan uniquement** (ACCESS_FINE_LOCATION). Aucune déclaration « localisation en arrière-plan » n'est nécessaire. Elle demande aussi l'appareil photo, pour photographier la panne.

## 4. Pays et prix
- Prix : **gratuit**.
- Pays : France et Maroc en priorité. Vous pouvez ajouter la Belgique, les Pays-Bas, l'Espagne et l'Allemagne : l'inscription y est possible, avec le message « bientôt disponible ».

## 5. Notes de version (première publication)
```
Première version de Towzly :
• Demande de dépannage en quelques étapes, avec position GPS
• Carte des dépanneurs avec leur fourchette de prix, leur note et leur temps d'arrivée
• Prix ferme annoncé avant le départ, suivi du dépanneur en direct
• Règlement en espèces sur place, sans frais
• Espace dépanneur : missions autour de vous, 0 % de commission
```
