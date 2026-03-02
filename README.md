# AI Agent Boilerplate (Nx Monorepo)

Nx-based starter for projects that need:
- a backend API + database
- an admin/operator panel
- a Telegram bot as end-user client
- shared libs, uploads, i18n, and Docker-based devops

## Included apps
- `apps/backend` (NestJS + TypeORM + PostgreSQL)
- `apps/admin` (React + MUI + i18next)
- `apps/bot` (NestJS + Telegraf)

## Included core features
- Backend authentication, authorization, RBAC, refresh-token flow.
- Admin login/session handling + permission-based routes.
- Admin shell with RTL/LTR, language switch (`en`/`fa`), and theme modes (`light`/`dark`/`system`).
- Starter admin pages for dashboard, users, tickets, outbound messages, settings, proxies, roles.
- Bot authentication against backend and direct user registration flow.
- Telegram message editor pipeline for outbound messaging (HTML/markdown-safe formatting + buttons + attachments).
- Ticketing system (user tickets + admin replies + ticket state management).
- Outbound messaging queue and bot-side dispatcher.
- Proxy pool management and proxy switching/reporting between bot and backend.
- JSON i18n resources across backend, bot, and admin.
- Upload storage structure under `uploads/`.

## Foldering guide
- `apps/` services
- `apps/admin/` admin UI app
- `libs/` shared reusable logic
- `uploads/` runtime uploads (`tickets/`, `outbound/`, `help/`, ...)
- `devops/` nginx and deployment notes
- `tools/` automation scripts (`start-tmux.sh`)

## Prerequisites
- Node.js 20 (`lts/iron`)
- npm 10+
- Docker + Docker Compose (optional but recommended)

## Quick start
1. Use Node 20:
   ```bash
   export NVM_DIR="$HOME/.nvm"
   source "$NVM_DIR/nvm.sh"
   nvm install lts/iron
   nvm use lts/iron
   node -v
   ```
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Configure environment:
   ```bash
   cp .env.sample .env
   ```
   Set at minimum:
   - `TELEGRAM_BOT_TOKEN`
   - `JWT_SECRET` / `JWT_REFRESH_SECRET`
   - `ADMIN_BOOTSTRAP_USERNAME` / `ADMIN_BOOTSTRAP_PASSWORD`
4. Run migrations:
   ```bash
   npm run migration:run
   ```
5. Start services:
   ```bash
   npm run start:backend
   npm run start:bot
   npm run start:admin
   ```

## Useful scripts
- `npm run build:backend`
- `npm run build:bot`
- `npm run build:admin`
- `npm run test`
- `npm run lint`
- `npm run start:tmux`
- `npm run docker:up`
- `npm run docker:down`

## Docker stack
`docker-compose.yml` includes:
- `postgres`
- `redis`
- `migrations`
- `backend`
- `bot`
- `admin`
- `nginx` (routes `/api`, `/uploads`, and admin path)

Bring up stack:
```bash
docker compose up --build
```

## Customization checklist for a new project
1. Rename apps/libs/package scopes (`backend`/`bot`/`admin` -> your product names).
2. Update RBAC permissions in `libs/utils/src/rbac.ts`.
3. Replace i18n keys/copy in:
   - `apps/admin/src/locales/*/common.json`
   - `apps/bot/src/app/locales/*.json`
   - `apps/backend/src/app/locales/*.json`
4. Trim optional modules not needed (donations/devops extras/etc.).
5. Update nginx routes and public admin base path.
6. Keep `.env.sample` in sync with any env changes.

## Notes
- Registration starts directly without invite codes.
- Database schema changes should always use TypeORM migrations.
- Bot should consume backend APIs, not direct external services.
