#!/usr/bin/env bash
# Usage:
#   DEPLOY_HOST=user@host bun run deploy                       # staging
#   DEPLOY_ENV=production DEPLOY_HOST=user@host bun run deploy
#   SKIP_TESTS=1 to skip lint and tests
#
# Tests locally, rsyncs the source, builds the image on the server, migrates, then
# restarts and waits for /health.
set -euo pipefail

: "${DEPLOY_HOST:?Set DEPLOY_HOST, e.g. DEPLOY_HOST=deploy@203.0.113.10}"
DEPLOY_ENV="${DEPLOY_ENV:-staging}"
DIR="/opt/overture-$DEPLOY_ENV"
COMPOSE="docker compose -f compose.prod.yaml"

if [[ "${SKIP_TESTS:-}" != "1" ]]; then
  echo "▸ Checks: lint, unit and e2e tests (needs 'bun run db:up')"
  bun run lint
  bun run test
  bun run test:e2e
fi

echo "▸ Deploying to $DEPLOY_ENV ($DEPLOY_HOST:$DIR)"
# Leading slashes anchor to the project root, so src/storage/ is still copied.
rsync -az --delete \
  --exclude node_modules --exclude /dist --exclude /.git --exclude /storage \
  --exclude /.env --exclude '/.env.*' --exclude /coverage --exclude /scripts/seed/photos \
  ./ "$DEPLOY_HOST:$DIR/"

echo "▸ Building, migrating and restarting on the VPS"
ssh "$DEPLOY_HOST" bash -s <<REMOTE
set -euo pipefail
cd $DIR
$COMPOSE build app
# Wait for a healthy Postgres, otherwise the migration can race its startup.
$COMPOSE up -d --wait postgres
# Migrate before swapping containers; if it fails the old version keeps running.
# The </dev/null stops compose from eating the rest of this heredoc from stdin.
$COMPOSE run --rm --no-deps -T app node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js < /dev/null
$COMPOSE up -d
for i in \$(seq 1 30); do
  if $COMPOSE exec -T app node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" < /dev/null; then
    echo "✓ $DEPLOY_ENV deployed and healthy"
    exit 0
  fi
  sleep 2
done
echo "✗ The new version did not become healthy. Logs:"
$COMPOSE logs --tail=50 app
exit 1
REMOTE
