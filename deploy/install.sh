#!/usr/bin/env bash
# Préparation d'un serveur Ubuntu 22.04/24.04 neuf (à lancer en root, une seule fois) :
#   curl -fsSL https://raw.githubusercontent.com/<compte>/depannage/main/deploy/install.sh | bash
# ou, après un git clone : sudo bash deploy/install.sh
set -euo pipefail
REPO_URL="${REPO_URL:-https://github.com/msellekAhmed/depannage.git}"
APP_DIR="${APP_DIR:-/opt/depannage}"
[ "$(id -u)" = 0 ] || { echo "À lancer en root (sudo)"; exit 1; }

echo "▶ Mises à jour système et sécurité automatique"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get upgrade -yq
apt-get install -yq ca-certificates curl git ufw fail2ban unattended-upgrades rclone
dpkg-reconfigure -fnoninteractive unattended-upgrades

echo "▶ Docker"
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
systemctl enable --now docker

echo "▶ Pare-feu : SSH, HTTP, HTTPS uniquement"
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw --force enable

echo "▶ Fichier d'échange (évite les arrêts par manque de mémoire pendant les builds)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "▶ Code de l'application dans $APP_DIR"
[ -d "$APP_DIR/.git" ] || git clone "$REPO_URL" "$APP_DIR"
cd "$APP_DIR/deploy"

if [ ! -f .env ]; then
  echo "▶ Génération des secrets dans deploy/.env"
  cp .env.example .env
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
  sed -i "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(openssl rand -hex 32)|" .env
  sed -i "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=$(openssl rand -hex 32)|" .env
  sed -i "s|^DATA_ENCRYPTION_KEY=.*|DATA_ENCRYPTION_KEY=$(openssl rand -base64 32)|" .env
  chmod 600 .env
fi

echo "▶ Sauvegarde quotidienne à 3 h 15"
cat > /etc/cron.d/depannage-backup <<CRON
15 3 * * * root $APP_DIR/deploy/backup.sh >> /var/log/depannage-backup.log 2>&1
CRON

cat <<MSG

✔ Serveur prêt. Étapes suivantes :
  1. nano $APP_DIR/deploy/.env      → DOMAIN, ACME_EMAIL, BREVO_API_KEY (e-mails des codes de vérification)
  2. Vérifier que les DNS pointent vers ce serveur (DOMAIN, www.DOMAIN, api.DOMAIN)
  3. bash $APP_DIR/deploy/deploy.sh
  4. Créer votre compte administrateur :
     cd $APP_DIR/deploy && docker compose -f docker-compose.prod.yml exec api npm run create-admin -- --email vous@exemple.com --phone +33612345678 --first Prénom --last Nom
  ⚠ Copiez DATA_ENCRYPTION_KEY de deploy/.env dans votre gestionnaire de mots de passe.
MSG
