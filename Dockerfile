# use the official Bun image, pinned to a specific version for reproducible builds
# see all versions at https://hub.docker.com/r/oven/bun/tags
ARG BUN_VERSION=1.4.4

# --- deps: install production dependencies only ---
FROM oven/bun:${BUN_VERSION}-alpine AS deps
WORKDIR /usr
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts \
    && rm -rf /root/.bun/install/cache

# --- runtime ---
FROM oven/bun:${BUN_VERSION}-alpine AS runtime
WORKDIR /usr

# patch OS packages, then add timezone + locale support
RUN apk upgrade --no-cache \
    && apk add --no-cache \
        tzdata \
        icu-data-full \
        icu-libs \
        musl-locales \
        musl-locales-lang \
    && ln -sf /usr/share/zoneinfo/Europe/Berlin /etc/localtime

ENV TZ=Europe/Berlin \
    LANG=de_DE.UTF-8 \
    LANGUAGE=de_DE:de \
    LC_ALL=de_DE.UTF-8 \
    NODE_ENV=production

COPY --from=deps /usr/node_modules node_modules
COPY package.json drizzle.config.ts ./
COPY ./src src

# run the app as the unprivileged bun user; app files stay root-owned (read-only)
USER bun
ENTRYPOINT [ "bun", "run", "src/index.js" ]
