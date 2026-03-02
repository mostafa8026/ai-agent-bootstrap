# syntax=docker/dockerfile:1.7-labs

FROM node:20-alpine AS base
WORKDIR /workspace
ENV NX_DAEMON=false

COPY package*.json ./
RUN npm ci
COPY . .

FROM base AS build
RUN npx nx build backend --skip-nx-cache

FROM node:20-alpine AS production-deps
WORKDIR /workspace
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

RUN apk add --no-cache postgresql-client zip

COPY --from=production-deps /workspace/node_modules ./node_modules
COPY --from=base /workspace/package*.json ./
COPY --from=build /workspace/dist/apps/backend ./dist/apps/backend

EXPOSE ${PORT}

CMD ["node", "dist/apps/backend/main.js"]
