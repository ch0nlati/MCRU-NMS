#!/bin/sh
set -eu

: "${POSTGRES_DB:?POSTGRES_DB required}"
: "${POSTGRES_USER:?POSTGRES_USER required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD required}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DIR="${BACKUP_DIR:-/backups}"
RETENTION="${BACKUP_RETENTION_DAYS:-14}"
FILE="$DIR/nms-$STAMP.dump"

mkdir -p "$DIR"
export PGPASSWORD="$POSTGRES_PASSWORD"

echo "[backup] start $STAMP db=$POSTGRES_DB"
pg_dump \
  --host="${POSTGRES_HOST:-db}" \
  --port="${POSTGRES_PORT:-5432}" \
  --username="$POSTGRES_USER" \
  --dbname="$POSTGRES_DB" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="$FILE.tmp"

if [ ! -s "$FILE.tmp" ]; then
  echo "[backup] ERROR empty dump" >&2
  rm -f "$FILE.tmp"
  exit 1
fi

pg_restore --list "$FILE.tmp" >/dev/null
mv "$FILE.tmp" "$FILE"
chmod 600 "$FILE"
sha256sum "$FILE" | cut -d' ' -f1 > "$FILE.sha256"
printf '{"at":"%s","file":"%s","bytes":%s,"sha256":"%s"}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(basename "$FILE")" "$(wc -c < "$FILE")" "$(cat "$FILE.sha256")" \
  > "$DIR/last-success.json"
TS="$(date +%s)"
printf '# HELP mcru_backup_last_success_timestamp_seconds Last successful backup (unix)\n# TYPE mcru_backup_last_success_timestamp_seconds gauge\nmcru_backup_last_success_timestamp_seconds %s\n# HELP mcru_backup_last_size_bytes Last backup size\n# TYPE mcru_backup_last_size_bytes gauge\nmcru_backup_last_size_bytes %s\n' \
  "$TS" "$(wc -c < "$FILE")" > "$DIR/last-success.prom.tmp"
mv "$DIR/last-success.prom.tmp" "$DIR/last-success.prom"
echo "[backup] ok $FILE $(wc -c < "$FILE") bytes"

find "$DIR" -type f -name 'nms-*.dump' -mtime +"$RETENTION" -delete
find "$DIR" -type f -name 'nms-*.dump.sha256' -mtime +"$((RETENTION + 1))" -delete
