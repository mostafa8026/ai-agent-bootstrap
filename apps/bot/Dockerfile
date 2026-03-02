# syntax=docker/dockerfile:1.7-labs

FROM node:20-alpine AS base
WORKDIR /workspace
ENV NX_DAEMON=false

COPY package*.json ./
RUN npm ci
COPY . .

FROM base AS build
RUN npx nx build bot --skip-nx-cache

FROM node:20-alpine AS production-deps
WORKDIR /workspace
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=production-deps /workspace/node_modules ./node_modules
COPY --from=base /workspace/package*.json ./
COPY --from=build /workspace/dist/apps/bot ./dist/apps/bot

EXPOSE ${PORT}

CMD ["node", "dist/apps/bot/main.js"]
