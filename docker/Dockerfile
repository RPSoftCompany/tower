# Base images are pinned by digest, so that a release is built on a known
# base; Dependabot (.github/dependabot.yml) proposes newer digests.

FROM node:26-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3 AS build

# Node 26 images no longer include yarn
RUN npm install -g yarn@1.22.22

RUN mkdir -p /home/tower

WORKDIR /home/tower

RUN addgroup -S tower && adduser -D -G tower tower

COPY ui ui
COPY backend backend

RUN chown -R tower:tower .

USER tower

WORKDIR /home/tower/ui
RUN yarn install --frozen-lockfile
RUN yarn run build

WORKDIR /home/tower/backend
RUN yarn install --frozen-lockfile
RUN yarn run build

# Only packages needed to run Tower
RUN yarn install --frozen-lockfile --production


# Not the image of Node.js: it includes npm, which Tower does not use and
# whose packages have vulnerabilities of their own
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e

# The ids of earlier images, so that mounted files stay readable. Before the
# packages: an upgrade of busybox adds the user klogd, which would take 101
RUN addgroup -S -g 101 tower && adduser -D -u 1001 -G tower tower

# The libraries Node.js needs
RUN apk upgrade --no-cache && apk add --no-cache libstdc++ libatomic
COPY --from=build /usr/local/bin/node /usr/local/bin/node

ARG VERSION=4.0.3
LABEL TOWER_VERSION=${VERSION}

WORKDIR /home/tower/backend

# Owned by root, so Tower cannot change its own files
COPY --from=build --chown=root:root /home/tower/backend/package.json ./
COPY --from=build --chown=root:root /home/tower/backend/node_modules node_modules
COPY --from=build --chown=root:root /home/tower/backend/dist dist
COPY --from=build --chown=root:root /home/tower/ui/dist/spa client
COPY --chown=root:root backend/.env_template .env

USER tower

ENV NODE_ENV=production

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD ["node", "dist/healthcheck"]

# Not through npm, so that Tower is told when the container is being stopped
ENTRYPOINT ["node", "dist/main"]
