FROM node:22-alpine AS build
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ .
# Baked in: the browser calls argus-mint at this URL. With ASSAY_MINT_PROXY set, assay proxies argus-mint
# itself (one origin, one port) and NEXT_PUBLIC_MINT_URL must be /mint: next.config.ts stops the build otherwise.
ARG NEXT_PUBLIC_MINT_URL=http://localhost:8108
ARG ASSAY_MINT_PROXY=
ENV NEXT_PUBLIC_MINT_URL=$NEXT_PUBLIC_MINT_URL ASSAY_MINT_PROXY=$ASSAY_MINT_PROXY
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# The port next listens on; compose publishes the same number so the logs match the URL.
ENV PORT=3108
# Every interface inside the container, so the published port reaches next. On the host,
# `npm start` stays on loopback unless ASSAY_BIND is set (pack-argus-assay-e5e68742ce).
ENV ASSAY_BIND=0.0.0.0
# Run as the image's unprivileged `node` user, not root. It owns /app so next can write .next/cache.
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3108
CMD ["npm", "start"]
