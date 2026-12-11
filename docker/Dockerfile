FROM node:26-alpine AS build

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


FROM node:26-alpine

ARG VERSION=3.8.0
LABEL TOWER_VERSION=${VERSION}

RUN addgroup -S tower && adduser -D -G tower tower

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
