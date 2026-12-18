# Dépannage Express — marketplace de dépannage automobile à la demande

MVP conforme au cahier des charges v1.0 : mise en relation d'automobilistes en panne avec des dépanneurs
indépendants et des entreprises de dépannage.

**Modèle de lancement : 0 € de frais, paiement en espèces sur place.**
- Le client voit une **estimation** (fourchette autour d'un prix de référence) avant de confirmer.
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
| `patron@demo.local` | Administrateur d'entreprise | « Dépannage Express SARL » |
| `tech@demo.local` | Collaborateur d'entreprise | |
| `admin@demo.local` | Administrateur plateforme | MFA TOTP obligatoire : scanner `docs/qr-admin-mfa.png` dans une application d'authentification (Microsoft Authenticator : « Autre compte »), ou saisir la clé `KVKFKRCPNZQUYMLXOVYDSQKJKZDTSRLD` |
| `support@demo.local` | Support (droits limités) | |

En développement, les codes OTP SMS sont affichés dans l'interface (`devCode`) et dans les journaux de l'API.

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
- Identifiant d'application : `fr.depannageexpress.depannage_mobile` (à adapter avant publication).

Écrans : connexion (MFA, vérification téléphone), inscription / invité, commande en 7 étapes (GPS, correction sur carte, photos, options, estimation, confirmation), suivi en temps réel avec prix annoncé, devis révisé, montant à régler en espèces, avis ; côté pro : disponibilité, offres avec compte à rebours, prix recommandé et saisie du prix annoncé, missions (étapes, GPS, itinéraire, appel, incident, devis, clôture avec montant encaissé et photo de livraison), historique et encaissements.

---

## 3. Architecture

### Backend (`backend/src/modules`)

`auth` (JWT + refresh rotatif, OTP, MFA TOTP, RBAC) · `customers` · `providers` (onboarding, documents, véhicules, zones, disponibilité) · `companies` (équipe, séparation stricte des données) · `catalog` · `pricing` (prix de référence → estimation client ± `pricing.estimateSpreadBps` et prix recommandé au pro) · `requests` · `matching` (séquentiel, attribution atomique par verrou Redis + verrouillage optimiste) · `lifecycle` (machine à états des demandes) · `interventions` (suivi GPS) · `quotes` (prix annoncé à l'acceptation, devis révisé avec approbation client) · `support` (tickets, incidents) · `notifications` · `realtime` (Socket.IO `/rt`) · `admin` (ADM-001→008, journal d'audit) · `geo` · `jobs` (expirations, relances).

Sécurité : mots de passe hachés, MFA admin, RBAC, limitation de débit, contrôle des fichiers téléversés, chiffrement AES-256-GCM des données sensibles, journal d'audit, en-têtes de sécurité. Format d'erreur uniforme `{code, message, details}`.

### Web (`web/src/app`)

`/depannage` (commande), `/demandes/[id]` (suivi), `/compte`, `/pro` (+ missions, inscription, onboarding), `/pro/entreprise`, `/admin` (tableau de bord avec montants encaissés et écart au prix recommandé, vérifications, demandes en cours, prestations & prix de référence, tickets, paramètres, audit), `/legal/[slug]`.

---

## 4. Tests

```bash
cd backend && npm test                 # 28 tests unitaires (estimation/prix recommandé, machine à états, éligibilité…)
cd backend && npm run test:e2e         # 24 tests de parcours sur base PostgreSQL dédiée (TEST_DATABASE_URL, défaut depannage_test)
cd web && npx tsc --noEmit && npm run lint && npm run build
cd mobile && flutter analyze && flutter test   # 7 tests
```

Les scénarios T01–T20 du cahier des charges sont couverts par les tests e2e backend et ont été rejoués dans un navigateur
(commande avec estimation → offre en temps réel avec prix recommandé → acceptation au prix choisi par le pro → étapes →
clôture avec montant encaissé en espèces → avis ; parcours admin avec MFA).

---

## 5. Ce qui est simulé en développement / à brancher pour la production

| Sujet | Développement | Production |
|---|---|---|
| SMS / OTP | Console + `devCode` | Brancher un fournisseur SMS (`SMS_PROVIDER`) |
| Notifications push | Temps réel Socket.IO uniquement | `FCM_SERVICE_ACCOUNT_B64` + configuration Firebase (google-services.json / GoogleService-Info.plist) |
| Itinéraires / ETA | Estimation à vol d'oiseau | `ROUTING_PROVIDER=google` ou `mapbox` + clé |
| Cartes | Tuiles OpenStreetMap | Fournisseur de tuiles avec contrat (Mapbox…) |
| Stockage des fichiers | Disque local (`STORAGE_DIR`) | Stockage objet chiffré |

En `NODE_ENV=production`, l'API refuse de démarrer sans `DATA_ENCRYPTION_KEY` et sans secrets JWT forts.

### Points à valider avant mise en production

- CGU/CGV (règlement direct client ↔ dépanneur, rôle de simple intermédiaire), politique de confidentialité (pages `/legal/*` à compléter), durées de conservation RGPD.
- Prix de référence, plafonds et amplitude de l'estimation (configurables dans le back-office).
- Retirer le trafic HTTP clair des applications mobiles et définir les identifiants de publication (App Store / Play Store).
