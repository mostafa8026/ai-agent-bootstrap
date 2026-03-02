#!/usr/bin/env bash
set -euo pipefail

BACKEND_HEALTH_URL="${BACKEND_HEALTH_URL:-http://localhost:${BACKEND_PORT:-3000}/api/health}"
BACKEND_HEALTH_CHECK_INTERVAL_SECONDS="${BACKEND_HEALTH_CHECK_INTERVAL_SECONDS:-2}"
START_LABEL="${START_LABEL:-bot}"
START_COMMAND="${START_COMMAND:-npm run start:prod:bot}"

check_backend() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS "$BACKEND_HEALTH_URL" >/dev/null 2>&1
    return $?
  fi

  if command -v wget >/dev/null 2>&1; then
    wget -q -O /dev/null "$BACKEND_HEALTH_URL" >/dev/null 2>&1
    return $?
  fi

  node -e "const u=new URL(process.env.BACKEND_HEALTH_URL);const mod=u.protocol==='https:'?require('https'):require('http');const req=mod.get(u,res=>{res.resume();process.exit(res.statusCode===200?0:1)});req.on('error',()=>process.exit(1));req.setTimeout(3000,()=>{req.destroy();process.exit(1)});"
}

echo "Waiting for backend health endpoint: $BACKEND_HEALTH_URL"
until check_backend; do
  sleep "$BACKEND_HEALTH_CHECK_INTERVAL_SECONDS"
done

echo "Backend is reachable. Starting $START_LABEL..."
exec bash -lc "$START_COMMAND"
