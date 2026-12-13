#!/usr/bin/env bash
# Uji E2E di lingkungan sementara (Docker), terpisah dari database dev.
# Pemakaian, dari folder utama repo:
#   bash scripts/e2e/run.sh crm              # bangun web, siapkan DB kosong + seed, uji CRM
#   bash scripts/e2e/run.sh magang           # skenario Panel Magang
#   SKIP_BUILD=1 bash scripts/e2e/run.sh crm # pakai image web dari jalan sebelumnya
# Butuh: Docker, Bun, dan Google Chrome atau Microsoft Edge.
set -euo pipefail
cd "$(dirname "$0")/../.."
SCENARIO="${1:-crm}"
if [ ! -f "scripts/e2e/$SCENARIO.ts" ]; then
	echo "Skenario tidak dikenal: $SCENARIO (pilihan: crm, magang)" >&2
	exit 1
fi

PG=nusadaya-e2e-pg REDIS=nusadaya-e2e-redis WEB=nusadaya-e2e-web
PG_PORT=15456 REDIS_PORT=16382 WEB_PORT=13000 API_PORT=13001
OUT="$PWD/.e2e"
API_PID=""

cleanup() {
	[ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
	docker rm -f "$PG" "$REDIS" "$WEB" >/dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup
mkdir -p "$OUT"

# Semua variabel diisi di sini supaya tidak ada yang terbaca dari .env dev
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:$PG_PORT/nusadaya_e2e"
export REDIS_URL="redis://127.0.0.1:$REDIS_PORT"
export JWT_SECRET="e2e-jwt-secret-hanya-untuk-pengujian-lokal-0123456789"
export OTP_HMAC_SECRET="e2e-otp-secret-hanya-untuk-pengujian-lokal-0123456789"
export RESEND_API_KEY="re_dummy" OTP_LOGIN_ENABLED=false
export NODE_ENV=development PORT="$API_PORT"
export ALLOWED_ORIGINS="http://127.0.0.1:$WEB_PORT" FRONTEND_URL="http://127.0.0.1:$WEB_PORT"
export STORAGE_PATH="$OUT/storage" BACKUP_PATH="$OUT/backups"
export E2E_PG_CONTAINER="$PG" E2E_DB=nusadaya_e2e E2E_OUT="$OUT"
export E2E_API="http://127.0.0.1:$API_PORT" E2E_WEB="http://127.0.0.1:$WEB_PORT"

if curl -s -o /dev/null "$E2E_API/health"; then
	echo "Port $API_PORT sedang dipakai. Hentikan dulu server di port itu." >&2
	exit 1
fi

if [ "${SKIP_BUILD:-}" != "1" ]; then
	echo "[1/4] Membangun web (beberapa menit)..."
	docker build -q -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL="$E2E_API" -t "$WEB" . >/dev/null
fi

echo "[2/4] Menyiapkan database kosong dan data seed..."
docker run -d --name "$PG" -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=nusadaya_e2e \
	-p "127.0.0.1:$PG_PORT:5432" postgres:15-alpine >/dev/null
docker run -d --name "$REDIS" -p "127.0.0.1:$REDIS_PORT:6379" redis:7-alpine >/dev/null
docker run -d --name "$WEB" -p "127.0.0.1:$WEB_PORT:3000" "$WEB" >/dev/null
for _ in $(seq 1 60); do
	docker exec "$PG" psql -h 127.0.0.1 -U postgres -d nusadaya_e2e -c "select 1" >/dev/null 2>&1 && break
	sleep 1
done
(cd apps/api && bunx drizzle-kit push --force && bun run seed.ts) > "$OUT/setup.log" 2>&1 ||
	{ tail -20 "$OUT/setup.log"; exit 1; }

echo "[3/4] Menyalakan API..."
(cd apps/api && exec bun src/index.ts) > "$OUT/api.log" 2>&1 &
API_PID=$!
for _ in $(seq 1 60); do
	curl -s -o /dev/null "$E2E_API/health" && curl -s -o /dev/null "$E2E_WEB/login" && break
	sleep 1
done

echo "[4/4] Menjalankan skenario $SCENARIO..."
bun "scripts/e2e/$SCENARIO.ts"
