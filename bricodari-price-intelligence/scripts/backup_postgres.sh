#!/usr/bin/env bash
# Backup Postgres (Docker) → ./backups/bricodari_YYYYMMDD_HHMMSS.sql.gz
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
SERVICE="${SERVICE:-db}"
DB_USER="${DB_USER:-bricodari}"
DB_NAME="${DB_NAME:-bricodari_prices}"
OUT_DIR="${OUT_DIR:-backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date +%Y%m%d_%H%M%S)"
OUT="$OUT_DIR/bricodari_${STAMP}.sql.gz"
echo "Dump $DB_NAME → $OUT"
docker compose -f "$COMPOSE_FILE" exec -T "$SERVICE" pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "$OUT"
echo "OK $OUT"
