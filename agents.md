# Agent Notes

## Project structure
- `apps/backend`: NestJS API (auth, RBAC, users, tickets, outbound messaging, settings, proxies).
- `apps/bot`: Telegram bot (backend-authenticated API client, registration, ticket flows, outbound processor, proxy pool switching).
- `apps/admin`: React + MUI admin dashboard (RTL/LTR, i18n, auth, RBAC, users/tickets/messages/proxies/settings pages).
- `libs/*`: shared utilities and helpers (`utils`, `shared`, `i18n`, `telegram-html`, `openai`).
- `devops`: deployment assets (Docker Compose, nginx config).
- `uploads`: runtime upload storage (tickets, outbound, help media, etc.).

## Setup
- Node.js: `lts/iron` (Node 20).
- Install dependencies: `npm ci`.
- Run with Nx scripts from root:
  - `npm run start:backend`
  - `npm run start:bot`
  - `npm run start:admin`
- Production-ish local stack: `npm run docker:up`.
- Convenience tmux launcher: `npm run start:tmux`.

## Core conventions
- Keep bot-to-3rd-party integrations behind backend APIs whenever possible.
- Reuse helpers in `libs/*` before adding duplicated logic.
- Update `.env.sample` immediately when adding/changing env vars.
- Update both locales together when changing copy (`en` + `fa`; add `ar` if already used in that flow).
- For DB schema changes, always ship a TypeORM migration:
  - `npm run migration:create -- apps/backend/src/db/migrations/<name>`
  - `npm run migration:generate -- apps/backend/src/db/migrations/<name>`
  - `npm run migration:run`
  - `npm run migration:revert`

## Boilerplate defaults
- Registration is direct by default (no invite code gate).
- Auth + RBAC is enabled from day one across backend and admin.
- Ticketing + outbound messaging are available in both backend and admin; bot polls outbound queue.
- Proxy pool and proxy health reporting are enabled between bot and backend.
