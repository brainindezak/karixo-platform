# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
ARG RELEASE_SHA
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_ARVAN_DIRECT_ORIGIN
ARG NEXT_PUBLIC_KARIXO_S3_DIRECT_ORIGIN
ARG NEXT_PUBLIC_SENTRY_ENVIRONMENT
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_URL=/api NEXT_PUBLIC_USE_MOCK_API=false NEXT_PUBLIC_REALTIME_ENABLED=false
RUN test "$(printf '%s' "$RELEASE_SHA" | grep -Ec '^[a-f0-9]{40}$')" = 1 && \
    test "$(printf '%s' "$NEXT_PUBLIC_SITE_URL" | grep -Ec '^https://[a-zA-Z0-9.-]+$')" = 1 && \
    CONTEXT=deploy-preview NEXT_PUBLIC_KARIXO_RELEASE_SHA="$RELEASE_SHA" npm run build:hosted

FROM node:22-bookworm-slim AS production-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ARG RELEASE_SHA
ENV NODE_ENV=production CONTEXT=production KARIXO_GERDOO=true KARIXO_RELEASE_SHA=$RELEASE_SHA NEXT_TELEMETRY_DISABLED=1
RUN test "$(printf '%s' "$RELEASE_SHA" | grep -Ec '^[a-f0-9]{40}$')" = 1 && printf '%s' "$RELEASE_SHA" > /app/image-release-sha
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=deps /app/package.json ./package.json
COPY scripts/managed-postgres.mjs scripts/managed-target.mjs scripts/release-jobs.mjs scripts/run-worker.mjs ./scripts/
USER node

FROM runtime AS worker
CMD ["node", "scripts/run-worker.mjs"]

FROM runtime AS web
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/src/core/realtime/endpoint.ts ./src/core/realtime/endpoint.ts
COPY --from=build /app/tsconfig.json ./tsconfig.json
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_ARVAN_DIRECT_ORIGIN
ARG NEXT_PUBLIC_KARIXO_S3_DIRECT_ORIGIN
ENV PORT=8080 NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN NEXT_PUBLIC_ARVAN_DIRECT_ORIGIN=$NEXT_PUBLIC_ARVAN_DIRECT_ORIGIN NEXT_PUBLIC_KARIXO_S3_DIRECT_ORIGIN=$NEXT_PUBLIC_KARIXO_S3_DIRECT_ORIGIN
COPY deploy/gerdoo/web-start.sh ./deploy/gerdoo/web-start.sh
EXPOSE 8080
CMD ["sh", "deploy/gerdoo/web-start.sh"]

# Job only. Do not attach to public ingress. Inject migration privileges only here.
FROM deps AS release
COPY . .
USER node
CMD ["sh", "deploy/gerdoo/release.sh", "plan"]

# Private backup job. pg_dump 18 can read older supported PostgreSQL servers.
# Mount CA and rclone config read-only, a quota-sized private TMPDIR, and
# inject backup-only credentials; never mount the age decrypt key here.
FROM postgres:18-bookworm AS backup
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends age rclone openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=production-deps /app/node_modules ./node_modules
COPY scripts/managed-postgres.mjs scripts/managed-target.mjs scripts/capture-postgres-backup.mjs ./scripts/
COPY deploy/gerdoo/publish-backup.sh ./deploy/gerdoo/
USER postgres
ENTRYPOINT ["node", "scripts/capture-postgres-backup.mjs"]
