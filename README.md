# Overture server

Backend for Overture, a dating app for iOS. NestJS 12, TypeScript (ESM), PostgreSQL 17 with TypeORM, and plain WebSockets for live chat.

## What it does

- Email sign-up and sign-in with JWT access tokens and rotating refresh tokens
- Onboarding, profile details and up to 6 photos (resized, EXIF stripped, stored on Cloudflare R2)
- Discover feed with like, pass and save, plus mutual-like matching that is safe under concurrent requests
- Chat with replies, reactions, typing indicators and read state, pushed over `/ws`
- In-app notifications and a home summary endpoint
- Rate-limited auth, health check, nightly database backups

## Run locally

Needs Docker and [Bun](https://bun.sh).

```bash
bun install
cp .env.example .env
bun run db:up             # Postgres, Mailpit (http://localhost:8025), Adminer (http://localhost:8080)
bun run migration:run
bun run start:dev         # http://localhost:3000
```

Optional: `bun run db:seed` creates 30 sample profiles with photos. Sign in as `<name>@seed.overture.dev` with password `playtime123`.

## Test

```bash
bun run db:test:prepare   # once, and after each new migration
bun run test              # unit
bun run test:e2e          # end to end, against the ai_dating_test database
```

Use `bun run test`, not `bun test`; the latter is Bun's own runner rather than Vitest.

## Migrations

`synchronize` is off, so every schema change goes through a migration.

```bash
bun run migration:generate src/database/migrations/<Name>
bun run migration:run      # also: migration:revert, migration:show
```

## Deploy

`compose.prod.yaml` runs the API, Postgres and a backup job on a single server behind an existing reverse proxy. Copy `deploy/env.example` to the server as `.env`, then:

```bash
DEPLOY_HOST=user@host bun run deploy
```

Pushes to `main` do this automatically through `.github/workflows/deploy.yml`: lint, type-check and both test suites run against a fresh Postgres and Mailpit, then the same script deploys to staging. It needs three repository secrets: `DEPLOY_HOST`, `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` (output of `ssh-keyscan <host>`).

To release, open a pull request from `main` into `production` and merge it; the deploy then waits for approval in the `production` environment. Only `main` can be merged into `production`. Its secrets live on that environment as `PROD_DEPLOY_HOST`, `PROD_DEPLOY_SSH_KEY` and `PROD_DEPLOY_KNOWN_HOSTS`.
