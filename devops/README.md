# Devops

This boilerplate uses the root `docker-compose.yml` + `.env`.

## Baseline flow
1. Copy `.env.sample` to `.env` and set production values.
2. Keep `DB_SYNCHRONIZE=false` in production.
3. Run migrations:
   ```bash
   npm run migration:run
   ```
4. Start services:
   ```bash
   docker compose up -d --build
   ```

## Reverse proxy (nginx)
- Nginx serves static root from `devops/nginx/root`.
- Admin is proxied under `/area55`.
- Backend is proxied under `/api`.
- Uploads are proxied under `/uploads`.

Template: `devops/nginx/default.conf.template`

## Persistent directories
- `DB_DATA_DIR` (Postgres)
- `REDIS_DATA_DIR` (Redis)
- `UPLOADS_DATA_DIR` (uploads and media)
- `LOGS_DATA_DIR` (backend logs)
