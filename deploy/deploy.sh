#!/usr/bin/env bash
# Met en ligne la dernière version de la branche main (première installation comme mises à jour).
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "deploy/.env absent : lancez d'abord install.sh"; exit 1; }
set -a; . ./.env; set +a
[ -n "${DOMAIN:-}" ] && [ -n "${DATA_ENCRYPTION_KEY:-}" ] || { echo "DOMAIN et DATA_ENCRYPTION_KEY doivent être renseignés dans deploy/.env"; exit 1; }
if [ "${VERIFICATION_CHANNEL:-email}" = sms ]; then
  [ "${SMS_PROVIDER:-console}" != console ] || echo "⚠ SMS_PROVIDER=console : aucun SMS ne sera envoyé, les inscriptions seront bloquées."
elif [ "${MAIL_PROVIDER:-}" = console ] || { [ -z "${MAIL_PROVIDER:-}" ] && [ -z "${BREVO_API_KEY:-}" ]; }; then
  echo "⚠ Aucun envoi d'e-mail configuré (BREVO_API_KEY vide) : les codes de vérification ne partiront pas, les inscriptions seront bloquées."
fi

C="docker compose -f docker-compose.prod.yml"
if [ "${1:-}" != "--no-pull" ]; then
  # Sauvegarde avant mise à jour (sauf première installation)
  $C ps -q db 2>/dev/null | grep -q . && ./backup.sh || true
  git -C .. pull --ff-only
fi
$C build --pull
$C up -d --remove-orphans
echo "▶ Attente du démarrage de l'API (migrations)…"
for i in $(seq 1 60); do
  if [ "$($C ps --format '{{.Health}}' api)" = healthy ]; then break; fi
  sleep 5
done
$C ps
docker image prune -f >/dev/null
echo "✔ En ligne : https://$DOMAIN  —  API : https://api.$DOMAIN/health"
