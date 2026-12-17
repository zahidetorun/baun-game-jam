# Uygulama, işçi, oyun sunucusu ve migrasyon aynı imajdan, farklı komutla çalışır.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /data/storage && chown -R node:node /data
USER node
EXPOSE 3000 3001
CMD ["npx", "next", "start", "-p", "3000"]
