#!/usr/bin/env bash
# Sauvegarde : base de données + fichiers déposés (documents, photos). Conservées BACKUP_KEEP_DAYS jours
# dans /var/backups/depannage, et copiées vers BACKUP_REMOTE (rclone) si renseigné.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
set -a; . ./.env; set +a
DEST=/var/backups/depannage; mkdir -p "$DEST"; chmod 700 "$DEST"
TS=$(date +%Y%m%d-%H%M)
C="docker compose -f docker-compose.prod.yml"
$C exec -T db pg_dump -U depannage -Fc depannage > "$DEST/db-$TS.dump"
$C exec -T api tar czf - -C /app storage > "$DEST/fichiers-$TS.tgz"
find "$DEST" -type f -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone copy "$DEST" "$BACKUP_REMOTE" --max-age 25h
fi
echo "$(date -Is) sauvegarde OK : $(du -sh "$DEST/db-$TS.dump" | cut -f1) base, $(du -sh "$DEST/fichiers-$TS.tgz" | cut -f1) fichiers"
