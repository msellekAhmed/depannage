# ── Build ──
# Image complète : OpenSSL (requis par Prisma) déjà présent, aucun apt-get nécessaire
FROM node:20-bookworm AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npx nest build

# ── Exécution ──
FROM node:20-bookworm
WORKDIR /app
ENV NODE_ENV=production
# node_modules complet : la CLI Prisma (migrations) et ts-node (seed de démonstration) en ont besoin
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
# Le script de données de démo réutilise le chiffrement et la configuration de src/
COPY --from=build /app/src ./src
COPY package.json tsconfig.json ./
RUN mkdir -p /app/storage && chown -R node:node /app/storage
USER node
EXPOSE 4000
# SEED_DEMO=true : charge le catalogue et les comptes de démonstration (sans effet si déjà présents)
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_DEMO\" = true ]; then npx ts-node prisma/seed.ts; fi && node dist/main.js"]
