#!/bin/sh
# Daily: dump the database, compress it, upload it to R2, keep 7 days locally.
# Restore: gunzip -c file.sql.gz | docker compose -f compose.prod.yaml exec -T postgres psql -U <user> <db>
set -eu
apk add --no-cache aws-cli >/dev/null
while true; do
  file="/backups/overture-$(date -u +%Y%m%d-%H%M).sql.gz"
  if pg_dump --no-owner | gzip > "$file"; then
    aws s3 cp "$file" "s3://$BACKUP_BUCKET/$BACKUP_PREFIX/$(basename "$file")" \
      --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" --only-show-errors \
      && echo "backup ok: $(basename "$file")" \
      || echo "backup upload FAILED (local copy kept): $(basename "$file")"
  else
    echo "pg_dump FAILED"
  fi
  find /backups -name '*.sql.gz' -mtime +7 -delete
  sleep 86400
done
