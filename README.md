# Towzly — marketplace de dépannage automobile à la demande

MVP conforme au cahier des charges v1.0 : mise en relation d'automobilistes en panne avec des dépanneurs
indépendants et des entreprises de dépannage.

**Modèle de lancement : 0 € de frais, paiement en espèces sur place.**
- Le client voit une **estimation** (fourchette autour d'un prix de référence) avant de confirmer.
- **Le client choisit lui-même son dépanneur sur une carte** : tous les dépanneurs dont la zone d'intervention couvre le lieu de la panne
  et qui savent réaliser la prestation, avec leur statut (*disponible* / *en mission* / *hors ligne*), la distance, l'heure d'arrivée
  estimée et un **prix approximatif** (prix de référence ajusté selon les tarifs habituels du dépanneur). La demande est envoyée au seul
  dépanneur choisi (2 min pour répondre, `matching.selectedOfferTimeoutSec`) ; s'il refuse ou ne répond pas, le client en choisit un
  autre sur la carte ou clique sur « Laisser la plateforme choisir » (attribution automatique au plus proche).
- **Position en direct du dépanneur** : en ligne, il reçoit aussi les demandes situées autour de sa position GPS
  (réglable dans son espace : activé par défaut, jusqu'à 30 km, de 5 à 150 km), en plus de ses zones d'intervention ; sur autoroute,
  seules les zones autorisées comptent. Une position de plus de 5 min (`location.liveMaxAgeSec`) n'est plus prise en compte, et
  aucune position n'est conservée hors ligne.
- **Suivi du dépanneur par le client** dès l'acceptation de la mission : position en direct, trajet parcouru et heure d'arrivée,
  que le dépanneur soit sur son tableau de bord ou sur l'écran de mission. Avant l'acceptation, seule une position approximative (~1 km) est affichée.
- **Recherche d'adresse** : adresses, villes, codes postaux, mais aussi **régions et départements** (« Île-de-France », « IDF »,
  « Val-d'Oise », « 95 »…), qui renseignent automatiquement le rayon d'une zone d'intervention. Pour le lieu de la panne, une région
  ou un département est jugé trop vague : le client doit préciser l'adresse, utiliser son GPS ou placer le repère.
- Le dépanneur reçoit un **prix recommandé** calculé à partir des prix de référence configurés dans le back-office
  (*Prestations & prix de référence*) et **annonce librement son prix** en acceptant la mission (plafond admin / tarif réglementé respectés).
- Tout supplément sur place passe par un nouveau devis accepté par le client.
- À la clôture, le dépanneur déclare le montant **encaissé en espèces** (≤ prix convenu). Aucune commission, aucun frais de service,
  aucune passerelle de paiement ; annulation toujours gratuite.

| Brique | Dossier | Technologie |
|---|---|---|
| API + temps réel | `backend/` | NestJS 10, TypeScript, Prisma, PostgreSQL 16 + PostGIS, Redis, Socket.IO |
| Application web (commande, espace client, espace pro/entreprise, back-office) | `web/` | Next.js 14 (App Router), React 18, Tailwind, Leaflet |
| Applications mobiles iOS et Android (modes client et professionnel) | `mobile/` | Flutter 3.27 / Dart 3.6 |
| Contrat d'API | `docs/openapi.json` | OpenAPI 3 (Swagger interactif sur `/docs` hors production) |

---

## 1. Démarrage rapide

### Avec Docker

```bash
docker compose up --build
```

Les migrations et les données de démonstration (catalogue + comptes ci-dessous) sont chargées automatiquement au démarrage
de l'API (`SEED_DEMO: "true"` dans `docker-compose.yml`, sans effet si elles existent déjà). Attendre la ligne
« API prête sur http://localhost:4000 » dans les journaux avant de se connecter.

- Web : http://localhost:3000 (utiliser `localhost`, pas `127.0.0.1`, autorisé par la configuration CORS)
- API : http://localhost:4000 (Swagger : http://localhost:4000/docs)

Repartir d'une base vide : `docker compose down -v` puis `docker compose up --build`.

### Sans Docker (développement)

Prérequis : Node 20, PostgreSQL 16 avec PostGIS 3.4, Redis 7.

```bash
cd backend && cp .env.example .env && npm ci && npx prisma migrate deploy && npm run seed && npm run dev
```

```bash
cd web && cp .env.example .env.local && npm ci && npm run dev
```

### Comptes de démonstration

Mot de passe commun : `Demo-Password-2026`

| Compte | Rôle | Remarque |
|---|---|---|
| `client@demo.local` | Client (Claire) | Renault Clio AB123CD |
| `pro@demo.local` | Dépanneur indépendant (Paul, Paris) | Vérifié, véhicule PRO01AA |
| `patron@demo.local` | Administrateur d'entreprise | « Rapido Dépannage SARL » |
| `tech@demo.local` | Collaborateur d'entreprise | |
| `admin@demo.local` | Administrateur plateforme | MFA TOTP obligatoire : scanner `docs/qr-admin-mfa.png` dans une application d'authentification (Microsoft Authenticator : « Autre compte »), ou saisir la clé `KVKFKRCPNZQUYMLXOVYDSQKJKZDTSRLD` |
| `support@demo.local` | Support (droits limités) | |

En développement, les codes de vérification (envoyés par e-mail par défaut, ou par SMS avec `VERIFICATION_CHANNEL=sms`) sont affichés dans l'interface (`devCode`) et dans les journaux de l'API.

**Tester une commande de bout en bout** (deux navigateurs, ou une fenêtre de navigation privée) :
1. Se connecter avec `pro@demo.local` (ou `tech@demo.local`), ouvrir *Espace pro* et cliquer **Passer en ligne** (autoriser la
   géolocalisation). Il reste en ligne (même application en arrière-plan ou
   téléphone en veille) jusqu'à ce qu'il passe lui-même hors ligne ou se déconnecte.
2. Avec `client@demo.local`, commander : le dépanneur apparaît *disponible* sur la carte. Les dépanneurs de démonstration couvrent
   toute la France métropolitaine (zone de démonstration ajoutée par `npm run seed` / Docker), le test fonctionne donc où que vous soyez.
3. Le dépanneur accepte (ou refuse) dans son espace ; le client suit la réponse en direct.

**Langue de l'interface** : le site et l'application sont en français pour les pays francophones (France, Belgique, Suisse,
Luxembourg, Maroc, Algérie, Tunisie, Canada, Afrique francophone, DOM-TOM…) et en anglais partout ailleurs. La langue change
aussitôt que l'utilisateur choisit son pays, y compris pendant l'inscription, sans perdre la saisie. Le back-office (/admin)
et les pages légales restent en français. Les textes français servent de clés : traductions dans `web/src/lib/i18n-en.ts`
et `mobile/lib/core/i18n_en.dart`. `npm run check:i18n` (web) et `flutter test test/i18n_test.dart` (mobile) signalent
tout texte sans traduction.

---

## 2. Application mobile (iOS / Android)

Une seule application Flutter avec bascule client ↔ professionnel selon le profil connecté.

```bash
cd mobile
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:4000          # émulateur Android
flutter run --dart-define=API_URL=http://localhost:4000          # simulateur iOS
flutter build apk --release --dart-define=API_URL=https://api.exemple.fr
flutter build ipa --release --dart-define=API_URL=https://api.exemple.fr
```

Variables `--dart-define` : `API_URL`, `MAP_TILES_URL`.

Configuration native déjà faite :
- **Android** : permissions Internet, localisation, caméra, vibration ; `minSdk 23` ; requêtes `tel:`/`https:` ; trafic HTTP clair autorisé pour le développement (**à retirer en production**).
- **iOS** : textes d'autorisation (localisation, caméra, photothèque), schémas `tel`/`https`, cible iOS 13.
- Identifiant d'application : `com.towzly.app` (à adapter avant publication).

Écrans : connexion (MFA, vérification téléphone), inscription / invité, commande en 7 étapes (GPS, correction sur carte, photos, options, estimation, confirmation), suivi en temps réel avec prix annoncé, devis révisé, montant à régler en espèces, avis ; côté pro : disponibilité, offres avec compte à rebours, prix recommandé et saisie du prix annoncé, missions (étapes, GPS, itinéraire, appel, incident, devis, clôture avec montant encaissé et photo de livraison), historique et encaissements.

---

## 3. Architecture

### Backend (`backend/src/modules`)

`auth` (JWT + refresh rotatif, OTP, MFA TOTP, RBAC) · `customers` · `providers` (onboarding, documents, véhicules, zones, disponibilité) · `companies` (équipe, séparation stricte des données) · `catalog` · `pricing` (prix de référence → estimation client ± `pricing.estimateSpreadBps` et prix recommandé au pro) · `requests` · `matching` (carte des dépanneurs couvrant le lieu avec disponibilité et prix approximatif, proposition au dépanneur choisi par le client, ou attribution automatique séquentielle ; acceptation atomique par verrou Redis + verrouillage optimiste) · `lifecycle` (machine à états des demandes) · `interventions` (suivi GPS) · `quotes` (prix annoncé à l'acceptation, devis révisé avec approbation client) · `support` (tickets, incidents) · `notifications` · `realtime` (Socket.IO `/rt`) · `admin` (ADM-001→008, journal d'audit) · `geo` · `jobs` (expirations, relances).

Sécurité : mots de passe hachés, MFA admin, RBAC, limitation de débit, contrôle des fichiers téléversés, chiffrement AES-256-GCM des données sensibles, journal d'audit, en-têtes de sécurité. Format d'erreur uniforme `{code, message, details}`.

### Web (`web/src/app`)

`/depannage` (commande), `/demandes/[id]` (suivi), `/compte`, `/pro` (+ missions, inscription, onboarding), `/pro/entreprise`, `/admin` (tableau de bord avec montants encaissés et écart au prix recommandé, vérifications, demandes en cours, prestations & prix de référence, tickets, paramètres, audit), `/legal/[slug]`.

---

## 4. Tests

```bash
cd backend && npm test                 # 32 tests unitaires (estimation/prix recommandé, machine à états, éligibilité…)
cd backend && npm run test:e2e         # 29 tests de parcours (dont choix du dépanneur sur la carte) sur base PostgreSQL dédiée (TEST_DATABASE_URL, défaut depannage_test)
cd web && npx tsc --noEmit && npm run lint && npm run build
cd mobile && flutter analyze && flutter test   # 8 tests
```

Les scénarios T01–T20 du cahier des charges sont couverts par les tests e2e backend et ont été rejoués dans un navigateur
(commande avec estimation → offre en temps réel avec prix recommandé → acceptation au prix choisi par le pro → étapes →
clôture avec montant encaissé en espèces → avis ; parcours admin avec MFA).

---

## Mise en production

Guide pas à pas (nom de domaine, serveur unique, HTTPS, SMS, sauvegardes, applications mobiles) : **[docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md)**. Fichiers : `deploy/`.

## 5. Ce qui est simulé en développement / à brancher pour la production

| Sujet | Développement | Production |
|---|---|---|
| Codes de vérification | Console + `devCode` | E-mail : `BREVO_API_KEY` + `MAIL_FROM` (domaine authentifié) ; ou SMS : `VERIFICATION_CHANNEL=sms`, `SMS_PROVIDER=brevo` (ou `twilio`) |
| Notifications push | Temps réel Socket.IO uniquement | `FCM_SERVICE_ACCOUNT_B64` + configuration Firebase (google-services.json / GoogleService-Info.plist) |
| Itinéraires / ETA | Estimation à vol d'oiseau | `ROUTING_PROVIDER=google` ou `mapbox` + clé |
| Cartes (web) | Carte vectorielle OpenFreeMap (`NEXT_PUBLIC_MAP_STYLE_URL`), libellés en français ; repli raster CARTO | Style MapLibre de votre choix (MapTiler, Stadia, OpenFreeMap…) |
| Cartes (mobile) | Tuiles raster OpenStreetMap (gratuites, sans clé, usage raisonnable, cache activé) | `MAP_TILES_URL` / `MAP_ATTRIBUTION` dans `deploy/.env` avec un fournisseur sous contrat quand le trafic grandit |
| Adresses | France : Géoplateforme IGN / BAN (`GEOCODER_FR_URL`) ; autres pays : Photon (`GEOCODER_PHOTON_URL`) | Idem, ou `GEOCODER_PROVIDER=google`/`mapbox` + clé |
| Stockage des fichiers | Disque local (`STORAGE_DIR`) | Stockage objet chiffré |

En `NODE_ENV=production`, l'API refuse de démarrer sans `DATA_ENCRYPTION_KEY` et sans secrets JWT forts.

### Pays

L'application fonctionne en Europe et en Afrique du Nord (17 pays pré-configurés : France, Belgique, Suisse, Maroc, Algérie, Tunisie…). Le pays est choisi dans l'en-tête (web) ou à côté de la saisie d'adresse (mobile) et transmis à l'API par l'en-tête `X-Country`. Il détermine : les suggestions d'adresses, l'indicatif téléphonique, l'identifiant d'entreprise (SIRET obligatoire à 14 chiffres en France seulement), la devise, le numéro d'urgence et le coefficient appliqué aux prix de référence. Le tarif autoroute réglementé ne s'applique qu'en France. Back-office → onglet **Pays** : activer/désactiver un pays, devise, coefficient de prix (les coefficients livrés sont indicatifs, à ajuster).

### Points à valider avant mise en production

- CGU/CGV (règlement direct client ↔ dépanneur, rôle de simple intermédiaire), politique de confidentialité (pages `/legal/*` à compléter), durées de conservation RGPD.
- Prix de référence, plafonds et amplitude de l'estimation (configurables dans le back-office).
- Retirer le trafic HTTP clair des applications mobiles et définir les identifiants de publication (App Store / Play Store).
