FROM node:22-bookworm-slim AS source

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps ./apps
COPY packages ./packages
COPY infra ./infra
COPY tsconfig.base.json tsconfig.json ./
# better-sqlite3 falls back to a native build when a matching prebuild is
# unavailable. Keep the builder self-contained so CI and ECS use the same
# reproducible toolchain.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
RUN npm ci
COPY . .
RUN npm run build

FROM source AS api

ENV NODE_ENV=production
EXPOSE 8787
CMD ["node", "--import", "tsx", "apps/api/src/index.ts"]

FROM caddy:2-alpine AS gateway
COPY --from=source /app/dist /srv
COPY infra/aliyun/Caddyfile /etc/caddy/Caddyfile
