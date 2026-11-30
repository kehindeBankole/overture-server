import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import type { App } from 'supertest/types.js';
import { PostgresRefreshTokenStore } from '../src/auth/postgres-refresh-token.store.js';
import { createTestApp, registration, resetDatabase } from './helpers.js';

// Runs the auth package's conformance checks for refresh token stores against the
// Postgres store, including parallel refreshes with one token (exactly one may win).
describe('PostgresRefreshTokenStore (contract)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const cases = authenticationStoreContract(
    () => ({ refreshTokens: app.get(PostgresRefreshTokenStore) }),
    { contracts: ['refreshTokens'], concurrent: true },
  );

  for (const contractCase of cases) {
    it(contractCase.name, () => contractCase.run());
  }

  it('a session survives a server restart (a deploy)', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send(registration({ email: 'restart@example.com' }))
      .expect(201);
    const { refreshToken } = res.body.session;

    // A brand-new app instance, as after a deploy: nothing carried over in memory.
    const restarted = await createTestApp();
    try {
      const refreshed = await request(restarted.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken })
        .expect(200);
      expect(refreshed.body.session.refreshToken).not.toBe(refreshToken);
    } finally {
      await restarted.close();
    }
  });
});
