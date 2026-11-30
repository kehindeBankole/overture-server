import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // e2e tests truncate tables, so they get their own database. Real env vars win over
    // .env, so this overrides DB_NAME. Run `bun run db:test:prepare` after each new migration.
    // Mail goes to Mailpit so tests can read reset codes back through its API.
    env: {
      DB_NAME: 'ai_dating_test',
      MAIL_PROVIDER: 'smtp',
      SMTP_URL: 'smtp://localhost:1025',
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_ROOT: join(tmpdir(), 'ai-dating-e2e-storage'),
      FILE_SIGNING_KEY: 'e2e-signing-key-at-least-32-characters',
      PUBLIC_BASE_URL: 'http://localhost:3000',
      // Tests sign up hundreds of users from one address.
      AUTH_RATE_LIMIT: '100000',
    },
    fileParallelism: false, // test files share one database
    // Real SMTP delivery to Mailpit is usually instant but has taken over 4 s under load.
    testTimeout: 15_000,
  },
});
