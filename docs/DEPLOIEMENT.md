# Mise en production — un seul serveur

Architecture : **un serveur virtuel (VPS)** sous Ubuntu, avec Docker. Tout tourne dessus :

```
Internet ──443──▶ Caddy (HTTPS automatique Let's Encrypt)
                   ├── https://DOMAINE          → site web (Next.js)
                   ├── https://www.DOMAINE      → redirection vers DOMAINE
                   └── https://api.DOMAINE      → API (NestJS) + temps réel (WebSocket)
                                                   ├── PostgreSQL/PostGIS (non exposé)
                                                   └── Redis (non exposé)
Sauvegarde chaque nuit (base + fichiers) sur le serveur et, si configuré, hors du serveur.
```

Les fichiers sont dans `deploy/` : `docker-compose.prod.yml`, `Caddyfile`, `.env.example`, `install.sh`, `deploy.sh`, `backup.sh`, `restore.sh`, `build-android.sh`.

---

## 1. Nom de domaine

1. Réservez `towzly.com` (et si possible `towzly.fr`, pour protéger la marque) chez un registraire : **OVHcloud** ou **Gandi** (français), ou Cloudflare Registrar. Comptez environ 10 à 15 € par an pour un `.com` et moins pour un `.fr`.
2. Avant d'acheter, vérifiez que le nom n'est pas déjà une marque déposée dans votre secteur, sur [data.inpi.fr](https://data.inpi.fr). Vérifiez aussi l'Union européenne (EUIPO, euipo.europa.eu) et les stores (App Store, Google Play). Dans l'idéal, déposez la marque (INPI, environ 190 € pour une classe).
3. Gardez la gestion DNS chez le registraire : c'est le plus simple.

## 2. Serveur

Taille conseillée : **4 vCPU, 8 Go de RAM, 80 Go de SSD, Ubuntu 24.04**. La construction du site web consomme beaucoup de mémoire ; 4 Go suffisent pour démarrer grâce au fichier d'échange créé par `install.sh`.

| Hébergeur | Où | Offre indicative | Prix indicatif |
|---|---|---|---|
| Hetzner Cloud | Allemagne / Finlande | CX32 ou CPX31 | ≈ 8 à 15 €/mois |
| OVHcloud VPS | France | VPS 4 vCPU / 8 Go | ≈ 10 à 15 €/mois |

Vérifiez les prix du jour. À la création :
- choisissez **Ubuntu 24.04** ;
- ajoutez votre **clé SSH** (évitez la connexion par mot de passe) ;
- activez les **sauvegardes ou instantanés automatiques** de l'hébergeur (environ 20 % du prix du serveur). C'est votre filet de sécurité si le serveur entier est perdu.

Notez l'**adresse IP** du serveur.

## 3. DNS

Chez le registraire, créez trois enregistrements qui pointent vers l'IP du serveur :

| Type | Nom | Valeur |
|---|---|---|
| A | `@` (domaine nu) | IP du serveur |
| A | `www` | IP du serveur |
| A | `api` | IP du serveur |

Si le serveur a une adresse IPv6, ajoutez aussi les mêmes noms en `AAAA`. La propagation prend de quelques minutes à quelques heures. Pour vérifier :

```bash
dig +short api.towzly.com
```

## 4. Codes de vérification : e-mail (obligatoire)

Les inscriptions, la commande sans compte, la connexion d'un compte pas encore vérifié et le mot de passe oublié demandent un code à 6 chiffres. Par défaut (`VERIFICATION_CHANNEL=email`), ce code est envoyé **par e-mail** via Brevo : gratuit jusqu'à 300 e-mails par jour. Sans envoi d'e-mail configuré, personne ne peut s'inscrire.

**Brevo, envoi d'e-mails** :
1. Créez un compte sur brevo.com (offre gratuite).
2. Dans *Paramètres → Clés API*, créez une clé.
3. Authentifiez votre domaine : *Paramètres → Expéditeurs, domaines et IP dédiées → Domaines → Ajouter un domaine* → `towzly.com`. Brevo affiche 3 ou 4 enregistrements DNS (code Brevo, DKIM, DMARC). Ajoutez-les chez OVH : *Web Cloud → Noms de domaine → towzly.com → Zone DNS → Ajouter une entrée* (type TXT ou CNAME, comme indiqué par Brevo), puis cliquez sur *Vérifier* dans Brevo (quelques minutes à quelques heures).
4. Créez l'expéditeur `no-reply@towzly.com` (nom « Towzly ») dans *Expéditeurs*.
5. Dans `deploy/.env` : `VERIFICATION_CHANNEL=email`, `BREVO_API_KEY=…`, `MAIL_FROM=no-reply@towzly.com`, `MAIL_FROM_NAME=Towzly`, puis `./deploy.sh`.
6. Testez : créez un compte avec votre adresse sur le site. Si l'e-mail n'arrive pas, regardez les courriers indésirables, puis les journaux : `docker compose -f docker-compose.prod.yml logs api | grep Mail`.

Les comptes déjà vérifiés par SMS restent vérifiés. Le code reste rattaché au numéro de téléphone : on peut repasser au SMS plus tard sans rien changer aux comptes.

**Repasser au SMS plus tard** : `VERIFICATION_CHANNEL=sms`, avec `SMS_PROVIDER=brevo` (crédits SMS achetés sur Brevo, `SMS_SENDER=Towzly`, 11 caractères au maximum, sans espace ni accent ; certains pays comme le Maroc ou l'Algérie exigent d'enregistrer le nom d'expéditeur auprès du support Brevo) ou `SMS_PROVIDER=twilio` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`).

## 5. Installation

Connectez-vous au serveur :

```bash
ssh root@IP_DU_SERVEUR
```

Puis lancez l'installation. Elle met en place les mises à jour de sécurité automatiques, Docker, le pare-feu (seuls SSH, 80 et 443 restent ouverts), le fichier d'échange, le code dans `/opt/depannage`, des secrets générés au hasard et la sauvegarde de chaque nuit :

```bash
git clone https://github.com/msellekAhmed/depannage.git /opt/depannage && bash /opt/depannage/deploy/install.sh
```

> Si le dépôt GitHub est privé, la commande `git clone` demandera de quoi vous identifier. Créez un « deploy key » en lecture seule (GitHub → dépôt → Settings → Deploy keys) avec une clé SSH générée sur le serveur, puis clonez avec `git@github.com:msellekAhmed/depannage.git`.

Ensuite, complétez la configuration :

```bash
nano /opt/depannage/deploy/.env
```

Renseignez au minimum `DOMAIN` (sans `www`), `ACME_EMAIL` et `BREVO_API_KEY` (e-mails des codes de vérification, §4).

⚠ **Copiez `DATA_ENCRYPTION_KEY` dans votre gestionnaire de mots de passe.** Sans elle, les données chiffrées (comme les clés de double authentification) sont perdues, même avec une sauvegarde.

Mettez en ligne. Le premier lancement prend 5 à 10 minutes :

```bash
bash /opt/depannage/deploy/deploy.sh
```

Créez votre compte administrateur. La commande affiche le mot de passe et la clé de double authentification à saisir dans Google Authenticator ou Microsoft Authenticator **sur votre téléphone** (« Saisir une clé de configuration ») :

```bash
cd /opt/depannage/deploy && docker compose -f docker-compose.prod.yml exec api npm run create-admin -- --email vous@exemple.com --phone +33612345678 --first Prénom --last Nom
```

Relancer la même commande avec le même e-mail réinitialise le mot de passe et la clé, en cas de perte. Ajoutez `--role SUPPORT` pour un compte du support.

Vérifiez ensuite que tout répond :
- `https://DOMAINE` : le site ;
- `https://api.DOMAINE/health` : doit répondre `ok` ;
- `https://DOMAINE/admin` : connexion avec le compte créé.

En production, aucun compte de démonstration n'est créé. Le catalogue des prestations, les prix de référence et les pays sont créés une seule fois ; vos modifications faites dans le back-office ne sont jamais écrasées.

## 6. Mises à jour

Après chaque `git push` sur `main` :

```bash
bash /opt/depannage/deploy/deploy.sh
```

Le script sauvegarde d'abord, récupère le code, reconstruit, applique les migrations de base de données au démarrage de l'API, puis attend qu'elle réponde. Pendant la reconstruction, le site reste en ligne ; il y a seulement quelques secondes de coupure au redémarrage.

## 7. Sauvegardes et restauration

- Chaque nuit à 3 h 15, la base de données et les fichiers déposés (documents, photos) sont sauvegardés dans `/var/backups/depannage`, conservés 14 jours. Journal : `/var/log/depannage-backup.log`.
- **Copie hors du serveur** (conseillée) : configurez une destination avec `rclone config`, par exemple Backblaze B2, Scaleway Object Storage ou OVH Object Storage (quelques centimes par mois), puis renseignez `BACKUP_REMOTE=nom:bucket/depannage` dans `.env`.
- Pour restaurer :

```bash
bash /opt/depannage/deploy/restore.sh /var/backups/depannage/db-AAAAMMJJ-HHMM.dump /var/backups/depannage/fichiers-AAAAMMJJ-HHMM.tgz
```

Testez une restauration une fois avant l'ouverture au public.

## 8. Surveillance

- Créez une sonde gratuite (UptimeRobot, Better Stack…) sur `https://api.DOMAINE/health` et `https://DOMAINE`, avec une alerte par e-mail ou SMS.
- Pour consulter les journaux de l'API :

```bash
cd /opt/depannage/deploy && docker compose -f docker-compose.prod.yml logs -f --tail 200 api
```

- Pour voir l'état des services :

```bash
cd /opt/depannage/deploy && docker compose -f docker-compose.prod.yml ps
```

## 9. Applications mobiles

Les applications doivent pointer vers l'API en HTTPS. La version publiée refuse le HTTP non chiffré.

### Android : construction sur le serveur

Rien à installer : la construction se fait dans Docker, sur le serveur de production. En root :

```bash
bash /opt/depannage/deploy/build-android.sh
```

La première fois, comptez 10 à 20 minutes ; les suivantes sont plus rapides grâce aux caches. Le script :
- récupère la dernière version du code (`git pull`) ;
- crée au premier lancement la **clé de signature** dans `/opt/towzly-android/` (hors du dépôt Git) ;
- construit l'application pour `https://api.<DOMAIN>` (lu dans `deploy/.env`) ;
- produit dans `/opt/towzly-android-builds/` un fichier **`.aab`** (pour Google Play) et un **`.apk`** (pour tester sur un téléphone) ;
- numérote chaque version avec le nombre de commits : un nouveau `git pull` donne un numéro plus grand, comme l'exige Google Play.

Récupérez les fichiers sur votre ordinateur (commande à lancer **sur votre ordinateur**) :

```bash
scp "ubuntu@IP_DU_SERVEUR:/opt/towzly-android-builds/*" .
```

⚠ **Sauvegardez une fois la clé de signature** hors du serveur (gestionnaire de mots de passe ou clé USB). Sur le serveur, en root :

```bash
tar -czf /home/ubuntu/towzly-android-cle.tgz -C /opt towzly-android/upload-keystore.jks towzly-android/key.properties && chown ubuntu /home/ubuntu/towzly-android-cle.tgz
```

puis, sur votre ordinateur :

```bash
scp ubuntu@IP_DU_SERVEUR:towzly-android-cle.tgz .
```

et supprimez la copie du serveur (`rm /home/ubuntu/towzly-android-cle.tgz`). Avec la « signature d'application par Google Play » (activée par défaut), cette clé ne sert qu'à envoyer les mises à jour : en cas de perte, Google peut la réinitialiser, mais cela prend quelques jours.

### Ce que fait l'application

- **Lancement** : écran de démarrage aux couleurs de Towzly (dépanneuse au centre, fond sable), puis courte animation du logo (2 secondes environ, un appui la passe ; écourtée si le téléphone est réglé sur « animations réduites »). Images dans `mobile/assets/brand/towzly-splash-*.png` ; écrans natifs : `android/app/src/main/res/drawable*/launch_*`, `splash_icon.png`, `ios/Runner/Assets.xcassets/LaunchImage.imageset`.
- **Inscription des professionnels** : depuis l'accueil (« Vous êtes dépanneur ? Devenez partenaire ») ou l'écran de connexion. Dépanneur indépendant ou entreprise, mêmes informations que sur le site ; après le code de vérification, le dossier (ou l'espace entreprise) s'ouvre directement.
- **Langues** : arabe au Maroc, en Algérie et en Tunisie (interface de droite à gauche, chiffres latins), français dans les pays francophones, anglais ailleurs ; la langue suit le pays choisi, sur le site comme dans l'application (le back-office reste en français). Traductions : `mobile/lib/core/i18n_en.dart`, `i18n_ar.dart`, `web/src/lib/i18n-en.ts`, `i18n-ar.ts` ; les tests vérifient qu'aucun texte n'en manque. Les pages légales détaillées et certains messages envoyés par le serveur restent en français.
- **Mot de passe** : un bouton « œil » permet de l'afficher pendant la saisie (connexion, inscription, nouveau mot de passe).
- **Validation du dossier** : le dépanneur (ou le responsable de l'entreprise, et les dépanneurs validés avec elle) reçoit une notification sur son téléphone et un e-mail, en français, en arabe ou en anglais selon son pays.

### Android : publication sur Google Play

1. Créez un compte développeur sur play.google.com/console (25 $ une seule fois). La vérification d'identité de Google peut prendre quelques jours. Les **comptes personnels récents** doivent faire un test fermé avec au moins 12 testeurs pendant 14 jours avant de pouvoir publier ; un **compte d'organisation** (avec numéro D-U-N-S) en est dispensé.
2. *Créer une application* : nom « Towzly », langue française, application gratuite.
3. *Tester et publier › Tests internes › Créer une release* : importez le fichier `.aab`, ajoutez votre adresse e-mail dans les testeurs, puis installez l'application depuis le lien de test.
4. Avant la publication, renseignez dans *Contenu de l'application* :
   - **Règles de confidentialité** : `https://<DOMAIN>/legal/confidentialite` (à compléter avec vos informations) ;
   - **Suppression du compte** : `https://<DOMAIN>/compte` (aussi possible dans l'application, menu ⋮) ;
   - **Sécurité des données** : nom, téléphone, e-mail, position précise (au premier plan uniquement, pour la demande de dépannage et le suivi du dépanneur), photos ; données chiffrées en transit ; aucune donnée vendue ni partagée à des fins publicitaires ;
   - **Accès à l'application** : un compte de test client et un compte de test dépanneur pour l'équipe de Google (comptes déjà vérifiés, que vous créez vous-même : le code de vérification arrive par e-mail) ;
   - classification du contenu, public cible (adultes), catégorie « Auto et véhicules ».

### iOS (depuis un Mac avec Xcode)

```bash
flutter build ipa --release --dart-define=API_URL=https://api.towzly.com
```

### À prévoir

- comptes développeur : Google Play (25 $ une seule fois) et Apple Developer (99 $ par an) ;
- fond de carte mobile : par défaut les tuiles d'OpenStreetMap (gratuites, sans clé, mention « © les contributeurs OpenStreetMap » affichée, cache activé). Leurs règles interdisent un usage intensif : quand le trafic grandit, prenez une offre MapTiler ou Stadia et renseignez `MAP_TILES_URL` (et `MAP_ATTRIBUTION`) dans `deploy/.env`, `build-android.sh` les reprend ;
- notifications push (Firebase Cloud Messaging, gratuit) : le projet Firebase « towzly » est en place, son fichier `mobile/android/app/google-services.json` est dans le dépôt (pas un secret). Côté serveur, la clé du compte de service (console Firebase → ⚙️ Paramètres du projet → *Comptes de service* → *Générer une nouvelle clé privée*) va, encodée en base64, dans `FCM_SERVICE_ACCOUNT_B64` de `deploy/.env`, puis `./deploy.sh`. Sans elle, les notifications sont seulement journalisées. Les notifications arrivent sur le canal Android « Dépannages » (priorité haute) ; elles peuvent être coupées pour tous depuis le back-office (réglage `notifications.pushEnabled`). Pour iOS : ajouter l'app iOS dans Firebase (`GoogleService-Info.plist`) et la clé APNs.

## Pays, devises et prix

- **Pays ouverts** : France et Maroc. Dans les autres pays proposés, l'inscription reste possible, avec un message (dans la langue du navigateur ou du téléphone : français, anglais, néerlandais, allemand, espagnol, italien, portugais, polonais, arabe) indiquant que le service n'y est pas encore configuré. Pour ouvrir un pays : back-office → *Pays* → *Modifier* → cocher « Service ouvert ».
- **Devise** : celle du pays de la panne (euro, dirham « DH »…). **Prix** : barème France × facteur du pays (Maroc : 4), modifiable dans le même écran.
- **Fourchette par dépanneur** : chaque dépanneur de la carte affiche sa propre fourchette (celle de l'estimation, ajustée selon les prix qu'il a réellement encaissés). Seul le tarif réglementé des autoroutes françaises reste un prix unique.

## 10. Avant l'ouverture au public

- [ ] Pages légales `/legal/*` : mentions légales, CGU (rôle d'intermédiaire, paiement direct en espèces), politique de confidentialité (RGPD).
- [ ] E-mails de code reçus (Gmail, Outlook, Yahoo…), domaine authentifié dans Brevo et pas de classement en indésirables.
- [ ] Compte administrateur avec double authentification, et `DATA_ENCRYPTION_KEY` sauvegardée hors du serveur.
- [ ] Sauvegarde hors du serveur configurée et restauration testée.
- [ ] Prix de référence et coefficients par pays vérifiés dans le back-office.
- [ ] Sonde de disponibilité active.

## Coûts mensuels indicatifs

| Poste | Coût |
|---|---|
| Serveur 8 Go + sauvegardes de l'hébergeur | ≈ 12 à 18 € |
| Nom de domaine (.com + .fr) | ≈ 2 € (payé à l'année) |
| Sauvegarde hors du serveur | < 1 € |
| E-mails de vérification | 0 € jusqu'à 300 par jour (Brevo gratuit) ; SMS en option, quelques centimes par code |
| Carte, adresses, certificats HTTPS | 0 € (OpenFreeMap, IGN/BAN, Photon, Let's Encrypt) |
