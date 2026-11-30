import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import {
  createTestApp,
  registerUser,
  registration,
  resetDatabase,
} from './helpers.js';

describe('/auth (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST /auth/register', () => {
    const register = (overrides: Record<string, unknown> = {}) =>
      http().post('/auth/register').send(registration(overrides));

    it('creates the account with name, date of birth, country and rules consent', async () => {
      const res = await register({
        email: '  Ada@Example.com ',
        country: 'ng',
      }).expect(201);

      expect(res.body.isNewUser).toBe(true);
      expect(res.body.session).toEqual({
        accessToken: expect.any(String),
        expiresIn: 900,
        refreshToken: expect.any(String),
      });

      const [row] = await app.get(DataSource).query(`
        SELECT email, display_name, to_char(date_of_birth, 'YYYY-MM-DD') AS dob, country,
               profile_status, rules_version, rules_accepted_at IS NOT NULL AS rules_accepted,
               (SELECT count(*) FROM dating_settings)::int AS settings
        FROM users`);
      expect(row).toEqual({
        email: 'ada@example.com', // trimmed and lowercased
        display_name: 'Ada',
        dob: '1995-06-15',
        country: 'NG', // uppercased
        profile_status: 'draft', // gender + interested-in come after sign-up
        rules_version: '2026-11-27',
        rules_accepted: true, // timestamp set by the server
        settings: 0, // created on first use, not at sign-up
      });
    });

    it('403 UNDER_18 and stores nothing at all', async () => {
      const res = await register({ dateOfBirth: '2015-01-01' }).expect(403);
      expect(res.body.code).toBe('UNDER_18');
      const [{ users }] = await app
        .get(DataSource)
        .query('SELECT count(*)::int AS users FROM users');
      expect(users).toBe(0);
    });

    it('409 EMAIL_TAKEN for an existing email, whatever its capitalisation', async () => {
      await registerUser(app, 'ada@example.com');
      const res = await register({ email: 'ADA@example.com' }).expect(409);
      expect(res.body.code).toBe('EMAIL_TAKEN');
    });

    it('400 WEAK_PASSWORD under 8 characters', async () => {
      const res = await register({ password: 'short' }).expect(400);
      expect(res.body.code).toBe('WEAK_PASSWORD');
    });

    it('400 VALIDATION_FAILED with a user-facing message per bad field', async () => {
      const res = await register({
        email: 'not-an-email',
        country: 'XX',
        rulesVersion: '2020-01-01',
      }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.fields).toEqual(
        expect.arrayContaining([
          { path: 'email', message: 'Enter a valid email address.' },
          { path: 'country', message: 'Choose your country.' },
          {
            path: 'rulesVersion',
            message: 'Agree to the latest Community Rules to continue.',
          },
        ]),
      );
    });

    it('requires every sign-up field', async () => {
      const res = await http()
        .post('/auth/register')
        .send({ email: 'ada@example.com', password: 'correct horse' })
        .expect(400);
      const paths = res.body.fields.map((f: { path: string }) => f.path);
      expect(paths).toEqual(
        expect.arrayContaining([
          'displayName',
          'dateOfBirth',
          'country',
          'rulesVersion',
        ]),
      );
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await registerUser(app, 'ada@example.com', 'correct horse');
    });

    it('returns a session for the right password', async () => {
      const res = await http()
        .post('/auth/login')
        .send({ email: 'Ada@example.com', password: 'correct horse' })
        .expect(200);
      expect(res.body.isNewUser).toBe(false);
      expect(res.body.session.accessToken).toEqual(expect.any(String));
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const wrongPassword = await http()
        .post('/auth/login')
        .send({ email: 'ada@example.com', password: 'wrong password' })
        .expect(401);
      const unknownEmail = await http()
        .post('/auth/login')
        .send({ email: 'nobody@example.com', password: 'correct horse' })
        .expect(401);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
      expect(wrongPassword.body).toEqual({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Email or password is incorrect.',
      });
    });
  });

  describe('POST /auth/refresh', () => {
    it('exchanges a refresh token once; reusing it is a 401', async () => {
      const {
        body: { session },
      } = await http().post('/auth/register').send(registration()).expect(201);

      const first = await http()
        .post('/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(200);
      expect(first.body.session.refreshToken).not.toBe(session.refreshToken);

      const reused = await http()
        .post('/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);
      expect(reused.body.code).toBe('UNAUTHORIZED');
    });
  });

  describe('protected routes', () => {
    it('401 UNAUTHORIZED without a token', async () => {
      const res = await http().get('/me').expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    });

    it('200 with the token from sign-up (the guard really accepts it)', async () => {
      const token = await registerUser(app);
      await http()
        .get('/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });

    it('401 for a forged token', async () => {
      await http()
        .get('/me')
        .set('Authorization', 'Bearer not.a.real.token')
        .expect(401);
    });

    it('401 once the user is deleted, even with a valid token', async () => {
      const token = await registerUser(app);
      await app.get(DataSource).query('DELETE FROM users');
      await http()
        .get('/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });
  });
});
