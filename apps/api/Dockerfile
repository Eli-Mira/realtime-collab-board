# syntax=docker/dockerfile:1
FROM node:20-alpine
WORKDIR /app

# Copy the workspace manifests first so npm ci can use the lockfile cache.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @collab/shared && npm run build -w @collab/api

ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
