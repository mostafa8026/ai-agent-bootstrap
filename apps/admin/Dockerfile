# syntax=docker/dockerfile:1.7-labs

FROM node:20-alpine AS base
WORKDIR /workspace
ENV NX_DAEMON=false

COPY package*.json ./
RUN npm ci
COPY . .

FROM base AS build
RUN npx nx build admin --skip-nx-cache

FROM nginx:1.27-alpine AS runtime
COPY --from=build /workspace/dist/apps/admin /usr/share/nginx/html
COPY apps/admin/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
