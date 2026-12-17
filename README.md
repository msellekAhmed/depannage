# Dépannage Express — marketplace de dépannage automobile à la demande

MVP conforme au cahier des charges v1.0 : mise en relation d'automobilistes en panne avec des dépanneurs
indépendants et des entreprises de dépannage, rémunération par commission.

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
flutter build apk --release --dart-define=API_URL=https://api.exemple.fr --dart-define=STRIPE_PUBLISHABLE_KEY=pk_live_...
flutter build ipa --release --dart-define=API_URL=https://api.exemple.fr --dart-define=STRIPE_PUBLISHABLE_KEY=pk_live_...
```

Variables `--dart-define` : `API_URL`, `STRIPE_PUBLISHABLE_KEY` (vide = paiement simulé), `MAP_TILES_URL`.

Configuration native déjà faite :
- **Android** : permissions Internet, localisation, caméra, vibration ; `minSdk 23` ; `MainActivity` en `FlutterFragmentActivity` et thèmes AppCompat/MaterialComponents (exigences Stripe) ; requêtes `tel:`/`https:` ; trafic HTTP clair autorisé pour le développement (**à retirer en production**).
- **iOS** : textes d'autorisation (localisation, caméra, photothèque), schémas `tel`/`https`, cible iOS 13.
- Identifiant d'application : `fr.depannageexpress.depannage_mobile` (à adapter avant publication).

Écrans : connexion (MFA, vérification téléphone), inscription / invité, commande en 7 étapes (GPS, correction sur carte, photos, options, prix, confirmation), suivi en temps réel, devis révisé, paiement, avis ; côté pro : disponibilité, offres avec compte à rebours, missions (étapes, GPS, itinéraire, appel, incident, devis, clôture avec photo de livraison), historique et gains.

---

## 3. Architecture

### Backend (`backend/src/modules`)

`auth` (JWT + refresh rotatif, OTP, MFA TOTP, RBAC) · `customers` · `providers` (onboarding, documents, véhicules, tarifs, zones, disponibilité) · `companies` (équipe, séparation stricte des données) · `catalog` · `pricing` (prix client = maximum garanti) · `requests` · `matching` (séquentiel, attribution atomique par verrou Redis + verrouillage optimiste) · `lifecycle` (machine à états des demandes) · `interventions` (suivi GPS) · `quotes` (devis révisé avec approbation client) · `payments` (Stripe Connect ou passerelle simulée, confirmation **uniquement** par webhook signé) · `invoices` (F-, C-, AV-) · `support` (tickets, incidents) · `notifications` · `realtime` (Socket.IO `/rt`) · `admin` (ADM-001→008, journal d'audit) · `geo` · `jobs` (expirations, relances).

Sécurité : mots de passe hachés, MFA admin, RBAC, limitation de débit, contrôle des fichiers téléversés, IBAN chiffré AES-256-GCM, journal d'audit, en-têtes de sécurité. Format d'erreur uniforme `{code, message, details}`.

### Web (`web/src/app`)

`/depannage` (commande), `/demandes/[id]` (suivi), `/compte`, `/pro` (+ missions, inscription, onboarding), `/pro/entreprise`, `/admin` (tableau de bord, vérifications, demandes en cours, catalogue, commissions, finances, tickets, audit), `/legal/[slug]`.

---

## 4. Tests

```bash
cd backend && npm test                 # 27 tests unitaires (tarification, machine à états, règles…)
cd backend && npm run test:e2e         # 22 tests de parcours sur base PostgreSQL dédiée (TEST_DATABASE_URL, défaut depannage_test)
cd web && npx tsc --noEmit && npm run lint && npm run build
cd mobile && flutter analyze && flutter test   # 5 tests
```

Les scénarios T01–T20 du cahier des charges sont couverts par les tests e2e backend et ont été rejoués dans un navigateur
(commande → offre en temps réel → acceptation → étapes → paiement simulé → avis ; parcours admin avec MFA).

---

## 5. Ce qui est simulé en développement / à brancher pour la production

| Sujet | Développement | Production |
|---|---|---|
| Paiement | Passerelle simulée avec webhooks HMAC (`POST /payments/:id/dev-simulate`) | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, clé publique web/mobile ; Stripe Connect à activer |
| SMS / OTP | Console + `devCode` | Brancher un fournisseur SMS (`SMS_PROVIDER`) |
| Notifications push | Temps réel Socket.IO uniquement | `FCM_SERVICE_ACCOUNT_B64` + configuration Firebase (google-services.json / GoogleService-Info.plist) |
| Itinéraires / ETA | Estimation à vol d'oiseau | `ROUTING_PROVIDER=google` ou `mapbox` + clé |
| Cartes | Tuiles OpenStreetMap | Fournisseur de tuiles avec contrat (Mapbox…) |
| Stockage des fichiers | Disque local (`STORAGE_DIR`) | Stockage objet chiffré |

En `NODE_ENV=production`, l'API refuse de démarrer sans Stripe, sans `DATA_ENCRYPTION_KEY` et sans secrets JWT.

### Points à valider avant mise en production

- Circuit des fonds (encaissement pour compte de tiers, statut d'agent de paiement Stripe Connect) — validation juridique (§21.6).
- Mentions de facturation, CGU/CGV, politique de confidentialité (pages `/legal/*` à compléter), durées de conservation RGPD.
- Montants des frais d'annulation et taux de commission (configurables dans le back-office).
- Retirer le trafic HTTP clair des applications mobiles et définir les identifiants de publication (App Store / Play Store).
