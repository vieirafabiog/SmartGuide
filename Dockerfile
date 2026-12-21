# syntax=docker/dockerfile:1
# ==============================================================================
# Smart Guide — Unified Single-Port Production Image (Web + API)
# Serves the compiled Expo Web SPA and Fastify REST API on the exact same port.
# Ready for Docker Compose, GHCR, Render, Railway, Fly.io, and Kubernetes.
# ==============================================================================

FROM --platform=$BUILDPLATFORM node:22-alpine AS web-builder
WORKDIR /web

ARG EXPO_PUBLIC_DEFAULT_LOCALE=pt-BR
ENV EXPO_PUBLIC_API_URL=""
ENV EXPO_PUBLIC_DEFAULT_LOCALE=$EXPO_PUBLIC_DEFAULT_LOCALE
ENV CI=true

COPY sg-web/package.json sg-web/package-lock.json ./
RUN npm ci

COPY sg-web/ ./
RUN npx expo export --platform web

FROM node:22-alpine AS api-builder
WORKDIR /api

COPY sg-api/package.json sg-api/package-lock.json ./
RUN npm ci

COPY sg-api/tsconfig.json sg-api/tsconfig.build.json ./
COPY sg-api/src ./src
COPY sg-api/drizzle ./drizzle

RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001
ENV WEB_DIST_DIR=/app/web-dist

RUN addgroup -S smartguide && adduser -S smartguide -G smartguide \
  && mkdir -p /app/uploads \
  && chown -R smartguide:smartguide /app

COPY --from=api-builder --chown=smartguide:smartguide /api/package.json ./
COPY --from=api-builder --chown=smartguide:smartguide /api/node_modules ./node_modules
COPY --from=api-builder --chown=smartguide:smartguide /api/dist ./dist
COPY --from=api-builder --chown=smartguide:smartguide /api/drizzle ./drizzle
COPY --from=web-builder --chown=smartguide:smartguide /web/dist ./web-dist

USER smartguide

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "const p=process.env.PORT||process.env.API_PORT||3001;fetch('http://127.0.0.1:'+p+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
