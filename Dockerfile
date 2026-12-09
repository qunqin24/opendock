# syntax=docker/dockerfile:1.7
#
# OpenDock web app. One image serves the public site, the admin, the API and
# the MCP endpoint, and runs the daily data refresh itself.
#
#   docker build -t opendock .
#   docker run -p 3000:3000 -v opendock:/data opendock
#
# Data lives in /data (OPENDOCK_HOME); an empty volume is filled from the
# snapshot baked into the image on first start. See docker-compose.yml for a
# setup with PostgreSQL.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1 PNPM_HOME=/pnpm PATH=/pnpm:$PATH
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# The pnpm version pinned in package.json ("packageManager").
RUN npm install -g "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/core/package.json packages/core/
COPY packages/cli/package.json packages/cli/
COPY packages/opencode-plugin/package.json packages/opencode-plugin/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY . .
# The commit shown in /admin/settings/about (there is no .git in the build context).
ARG OPENDOCK_COMMIT=""
ENV OPENDOCK_COMMIT=${OPENDOCK_COMMIT}
# next build + copy .next/static and public into the standalone folder.
RUN pnpm build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
LABEL org.opencontainers.image.source=https://github.com/qunqin24/opendock \
      org.opencontainers.image.description="OpenDock: plugin directory and rankings for OpenCode" \
      org.opencontainers.image.licenses=MIT
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    OPENDOCK_HOME=/data
WORKDIR /app
# The standalone server, laid out like the repo so apps/web/lib/paths.ts finds
# the crawler (scripts/), migrations (packages/db/drizzle) and seed data
# (src/data, data/) two levels above apps/web.
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build /repo/scripts ./scripts
COPY --from=build /repo/packages/core ./packages/core
COPY --from=build /repo/packages/db/drizzle ./packages/db/drizzle
COPY --from=build /repo/src/data ./src/data
COPY --from=build /repo/data ./data
# The crawler imports @opendock/core; the standalone node_modules may not carry it.
RUN rm -rf scripts/test node_modules/@opendock/core \
 && mkdir -p node_modules/@opendock /data \
 && ln -s ../../packages/core node_modules/@opendock/core \
 && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
WORKDIR /app/apps/web
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# HOSTNAME stays 0.0.0.0 here even if the runtime sets it to the container id
# (next-intl's rewrites break otherwise; see AGENTS.md).
CMD ["sh", "-c", "HOSTNAME=0.0.0.0 exec node server.js"]
