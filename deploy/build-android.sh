#!/usr/bin/env bash
# Construit l'application Android de production, signée, dans Docker (aucun SDK à installer) :
#   - towzly-<version>.aab : à envoyer sur la Google Play Console ;
#   - towzly-<version>.apk : à installer directement sur un téléphone pour tester.
# À lancer en root sur le serveur : bash /opt/depannage/deploy/build-android.sh
#
# La clé de signature (upload key) est créée au premier lancement dans $KEY_DIR, hors du dépôt Git.
# Sauvegardez ce dossier : sans lui, il faut demander à Google une réinitialisation de la clé d'importation.
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/depannage}"
KEY_DIR="${KEY_DIR:-/opt/towzly-android}"
OUT_DIR="${OUT_DIR:-/opt/towzly-android-builds}"  # lisible par l'utilisateur ubuntu (scp), contrairement à $KEY_DIR
IMAGE="${FLUTTER_IMAGE:-instrumentisto/flutter:3.27.1}"

# Toujours construire la dernière version publiée (NO_PULL=1 pour construire le code tel quel),
# puis relancer le script à jour.
if [ "${NO_PULL:-}" != 1 ]; then
  echo "▶ Récupération de la dernière version du code"
  git -C "$APP_DIR" pull --ff-only
  NO_PULL=1 exec bash "$APP_DIR/deploy/build-android.sh" "$@"
fi
# Options docker run supplémentaires (rarement utile, ex. réseau d'un proxy d'entreprise)
read -r -a EXTRA <<< "${DOCKER_RUN_ARGS:-}"

# Lecture de quelques valeurs de deploy/.env (sans l'exécuter)
env_get() { { [ -f "$APP_DIR/deploy/.env" ] && sed -n "s/^$1=//p" "$APP_DIR/deploy/.env" | tail -1 | sed 's/^["'"'"']//; s/["'"'"']$//'; } || true; }
DOMAIN="${DOMAIN:-$(env_get DOMAIN)}"
DOMAIN="${DOMAIN:?DOMAIN manquant (deploy/.env)}"
MAP_TILES_URL="${MAP_TILES_URL:-$(env_get MAP_TILES_URL)}"
MAP_ATTRIBUTION="${MAP_ATTRIBUTION:-$(env_get MAP_ATTRIBUTION)}"
API_URL="${API_URL:-https://api.$DOMAIN}"
case "$API_URL" in https://*) ;; *) echo "API_URL doit commencer par https://"; exit 1 ;; esac

# Numéro de version Android : doit augmenter à chaque envoi sur Google Play. Par défaut, le nombre de commits.
BUILD_NUMBER="${BUILD_NUMBER:-$(git -C "$APP_DIR" rev-list --count HEAD)}"
VERSION_NAME="$(sed -n 's/^version: *\([0-9.]*\).*/\1/p' "$APP_DIR/mobile/pubspec.yaml")"

mkdir -p "$KEY_DIR" "$OUT_DIR"
chmod 700 "$KEY_DIR"
chmod 755 "$OUT_DIR"

if [ ! -f "$KEY_DIR/upload-keystore.jks" ]; then
  echo "▶ Création de la clé de signature dans $KEY_DIR"
  PASS="$(openssl rand -hex 24)"
  docker run --rm "${EXTRA[@]}" -v "$KEY_DIR:/keys" "$IMAGE" keytool -genkeypair -v -keystore /keys/upload-keystore.jks \
    -storetype PKCS12 -storepass "$PASS" -keypass "$PASS" -alias upload -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Towzly, O=Towzly, C=FR" >/dev/null
  cat > "$KEY_DIR/key.properties" <<PROPS
storePassword=$PASS
keyPassword=$PASS
keyAlias=upload
storeFile=/keys/upload-keystore.jks
PROPS
  chmod 600 "$KEY_DIR/upload-keystore.jks" "$KEY_DIR/key.properties"
fi

echo "▶ Construction de Towzly $VERSION_NAME ($BUILD_NUMBER) pour $API_URL — 10 à 20 min la première fois"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
# Copie propre du code mobile (sans fichiers de build locaux)
tar -C "$APP_DIR/mobile" --exclude=./build --exclude=./.dart_tool --exclude=./android/.gradle -cf - . | tar -C "$WORK" -xf -
cp "$KEY_DIR/key.properties" "$WORK/android/key.properties"


# Caches Gradle et Dart conservés entre deux constructions (beaucoup plus rapide la fois suivante)
docker run --rm "${EXTRA[@]}" \
  -v "$WORK:/app" -v "$KEY_DIR:/keys:ro" \
  -v towzly-android-gradle:/root/.gradle -v towzly-android-pub:/root/.pub-cache \
  -e GRADLE_OPTS="-Dorg.gradle.daemon=false" \
  -e API_URL="$API_URL" -e MAP_TILES_URL="$MAP_TILES_URL" -e MAP_ATTRIBUTION="$MAP_ATTRIBUTION" \
  -e VERSION_NAME="$VERSION_NAME" -e BUILD_NUMBER="$BUILD_NUMBER" \
  -w /app "$IMAGE" bash -c 'set -e
    set -- --release --build-name="$VERSION_NAME" --build-number="$BUILD_NUMBER" --dart-define=API_URL="$API_URL" --dart-define=APP_VERSION="$VERSION_NAME ($BUILD_NUMBER)"
    [ -n "$MAP_TILES_URL" ] && set -- "$@" --dart-define=MAP_TILES_URL="$MAP_TILES_URL"
    [ -n "$MAP_ATTRIBUTION" ] && set -- "$@" --dart-define=MAP_ATTRIBUTION="$MAP_ATTRIBUTION"
    flutter config --no-analytics >/dev/null
    flutter pub get
    flutter build appbundle "$@"
    flutter build apk "$@"'

NAME="towzly-$VERSION_NAME-$BUILD_NUMBER"
cp "$WORK/build/app/outputs/bundle/release/app-release.aab" "$OUT_DIR/$NAME.aab"
cp "$WORK/build/app/outputs/flutter-apk/app-release.apk" "$OUT_DIR/$NAME.apk"
chmod 644 "$OUT_DIR/$NAME.aab" "$OUT_DIR/$NAME.apk"

cat <<MSG

✔ Application Android prête :
  $OUT_DIR/$NAME.aab   → Google Play Console
  $OUT_DIR/$NAME.apk   → installation directe sur un téléphone (test)
  Serveur : $API_URL

Pour les récupérer sur votre ordinateur (commande à lancer sur votre ordinateur, pas sur le serveur) :
  scp ubuntu@<IP_DU_SERVEUR>:$OUT_DIR/$NAME.* .
⚠ Sauvegardez une fois le dossier $KEY_DIR (clé de signature) hors du serveur.
MSG
