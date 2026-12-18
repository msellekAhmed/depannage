#!/usr/bin/env bash
# Restauration : bash restore.sh /var/backups/depannage/db-AAAAMMJJ-HHMM.dump [/var/backups/depannage/fichiers-….tgz]
# ⚠ Remplace la base actuelle. Nécessite la même DATA_ENCRYPTION_KEY que lors de la sauvegarde.
set -euo pipefail
cd "$(dirname "$0")"
DUMP=${1:?fichier .dump requis}; FILES=${2:-}
C="docker compose -f docker-compose.prod.yml"
read -r -p "Remplacer la base de production par $DUMP ? (oui/non) " ok; [ "$ok" = oui ] || exit 1
$C stop api
$C exec -T db pg_restore -U depannage -d depannage --clean --if-exists --no-owner < "$DUMP"
[ -n "$FILES" ] && $C run --rm -T --no-deps --entrypoint sh api -c 'tar xzf - -C /app' < "$FILES"
$C start api
echo "✔ Restauration terminée"
