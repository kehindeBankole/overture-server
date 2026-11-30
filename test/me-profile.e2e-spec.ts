import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, registerUser, resetDatabase } from './helpers.js';

describe('PATCH /me: profile (e2e)', () => {
  let app: INestApplication<App>;
  let token: string;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    token = await registerUser(app); // sign-up created an empty draft profile
  });

  afterEach(async () => {
    await app.close();
  });

  const patch = (body: unknown) =>
    request(app.getHttpServer())
      .patch('/me')
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  const getMine = () =>
    request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${token}`);

  const fieldPaths = (body: { fields?: { path: string }[] }) =>
    (body.fields ?? []).map((field) => field.path);

  it('starts as a draft holding what sign-up collected', async () => {
    const res = await getMine().expect(200);
    expect(res.body.profile).toMatchObject({
      status: 'draft',
      displayName: 'Ada',
      dateOfBirth: '1995-06-15',
      dateOfBirthLocked: true,
      country: 'NG',
      gender: null,
      interestedIn: [],
    });
  });

  it('becomes complete once gender and interested-in are added', async () => {
    const res = await patch({ gender: 'woman', interestedIn: ['man'] }).expect(
      200,
    );
    expect(res.body.profile.status).toBe('complete');
  });

  it('lets the user change country later', async () => {
    const res = await patch({ country: 'gb' }).expect(200);
    expect(res.body.profile.country).toBe('GB');
  });

  it('each user only sees their own profile', async () => {
    await patch({ displayName: 'Ada Lovelace' }).expect(200);
    const otherToken = await registerUser(app, 'sam@example.com');
    const res = await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    expect(res.body.profile.displayName).toBe('Ada'); // sam's own sign-up name, not ada's edit
  });

  describe('validation → 400 VALIDATION_FAILED with field paths', () => {
    it('rejects an unknown gender', async () => {
      const res = await patch({ gender: 'banana' }).expect(400);
      expect(res.body).toMatchObject({
        statusCode: 400,
        code: 'VALIDATION_FAILED',
      });
      expect(fieldPaths(res.body)).toEqual(['gender']);
    });

    it('rejects unknown keys (mass assignment)', async () => {
      const res = await patch({ userId: 'someone-else' }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.fields[0].message).toContain('userId');
    });

    it('points at the exact invalid array item', async () => {
      const res = await patch({ interestedIn: ['man', 'banana'] }).expect(400);
      expect(fieldPaths(res.body)).toEqual(['interestedIn.1']);
    });

    it('rejects an impossible date', async () => {
      const res = await patch({ dateOfBirth: '1995-02-30' }).expect(400);
      expect(fieldPaths(res.body)).toEqual(['dateOfBirth']);
    });

    it('rejects an empty interestedIn list and duplicates', async () => {
      await patch({ interestedIn: [] }).expect(400);
      await patch({ interestedIn: ['man', 'man'] }).expect(400);
    });

    it('rejects a bio over 500 characters', async () => {
      await patch({ bio: 'a'.repeat(501) }).expect(400);
    });

    it('returns user-facing field messages', async () => {
      const res = await patch({
        displayName: '   ',
        gender: 'banana',
        interestedIn: [],
        dateOfBirth: 'yesterday',
      }).expect(400);
      expect(res.body.fields).toEqual(
        expect.arrayContaining([
          { path: 'displayName', message: 'Enter your first name.' },
          { path: 'gender', message: 'Choose one of the options.' },
          { path: 'interestedIn', message: 'Choose at least one option.' },
          { path: 'dateOfBirth', message: 'Enter a valid date of birth.' },
        ]),
      );
    });

    it('rejects an empty body', async () => {
      const res = await patch({}).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('domain errors carry their own code', () => {
    it('accepts re-sending the same date of birth', async () => {
      const res = await patch({ dateOfBirth: '1995-06-15' }).expect(200);
      expect(res.body.profile.dateOfBirth).toBe('1995-06-15');
    });

    it('409 DOB_LOCKED: date of birth is final from sign-up', async () => {
      const res = await patch({ dateOfBirth: '1990-01-01' }).expect(409);
      expect(res.body).toEqual({
        statusCode: 409,
        code: 'DOB_LOCKED',
        message: 'Date of birth cannot be changed.',
      });
    });
  });

  it('persists to Postgres: a new app instance reads what the previous one wrote', async () => {
    await patch({ bio: 'Persisted' }).expect(200);
    await app.close();

    app = await createTestApp(); // same JWT secret, so the token is still valid
    const res = await getMine().expect(200);
    expect(res.body.profile.bio).toBe('Persisted');
  });

  it('other edits still work after the profile is complete', async () => {
    await patch({ gender: 'woman', interestedIn: ['man'] }).expect(200);
    const res = await patch({ bio: 'Hello' }).expect(200);
    expect(res.body.profile).toMatchObject({
      bio: 'Hello',
      status: 'complete',
    });
  });

  it('trims the name and accepts a valid update', async () => {
    const res = await patch({
      displayName: '  Ada  ',
      interestedIn: ['man', 'non_binary'],
    }).expect(200);
    expect(res.body.profile.displayName).toBe('Ada');
  });
});
