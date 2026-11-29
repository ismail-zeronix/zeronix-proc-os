# ZeronixOS production image: Next.js standalone server, non-root, no dev dependencies, no secrets.
#   docker compose -f docker-compose.prod.yml build      (production, see production/README.md)
#   docker compose up -d --build                          (office / local stack, docker-compose.yml)

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
# Which install the image is for, so the pages built ahead of time (manifest, legal pages) wear the right look and
# name: docker-compose.saas.yml passes "true"; Zeronix's build leaves it empty. The container still sets it at run time.
ARG MULTI_TENANT=""
ENV MULTI_TENANT=$MULTI_TENANT
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build
# Migrations run outside Next.js; bundle them to plain JS so the final image needs no tsx.
# No admin is seeded: the first administrator is created in the /setup wizard (a SaaS install: platform-admin, below).
RUN node_modules/.bin/esbuild scripts/migrate.ts scripts/platform-admin.ts scripts/saas-roles.ts --bundle --platform=node --target=node22 \
      --format=cjs --external:pg-native --outdir=dist-scripts

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# headless Chromium turns print pages into PDFs for emailed quotes (lib/pdf.ts); Liberation fonts match Arial/Helvetica
RUN apk add --no-cache chromium font-liberation
ENV CHROMIUM_PATH=/usr/bin/chromium-browser
# App files stay root-owned (read-only for the app user); only the cache and uploaded files are writable
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# the website chat widget (served at /widget/zeronix-chat.js)
COPY --from=build /app/widget ./widget
COPY --from=build /app/src/db/migrations ./src/db/migrations
COPY --from=build /app/src/db/site-migrations ./src/db/site-migrations
COPY --from=build /app/dist-scripts ./scripts
COPY scripts/docker-entrypoint.sh ./docker-entrypoint.sh
RUN sed -i 's/\r$//' docker-entrypoint.sh \
 && mkdir -p .next/cache .next/server/route-cache data/files data/site-media \
 && chown -R node:node .next/cache .next/server/route-cache data
USER node
EXPOSE 3000
ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
CMD ["node", "server.js"]
