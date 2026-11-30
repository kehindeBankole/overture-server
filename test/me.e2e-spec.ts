import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  createTestApp,
  registerUser,
  resetDatabase,
  uploadPhoto,
} from './helpers.js';

describe('GET /me (e2e)', () => {
  let app: INestApplication<App>;
  let token: string;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    token = await registerUser(app);
  });

  afterEach(async () => {
    await app.close();
  });

  const auth = <T extends { set: (k: string, v: string) => T }>(req: T) =>
    req.set('Authorization', `Bearer ${token}`);
  const me = () => auth(request(app.getHttpServer()).get('/me')).expect(200);
  const patch = (path: string, body: object) =>
    auth(request(app.getHttpServer()).patch(path)).send(body).expect(200);

  it('returns user, profile, settings and the next step in one call', async () => {
    const res = await me();
    expect(res.body).toEqual({
      user: { id: expect.any(String), email: 'ada@example.com' },
      profile: expect.objectContaining({
        status: 'draft',
        displayName: 'Ada',
        country: 'NG',
      }),
      photos: [],
      card: null, // no gender yet, so nothing that looks like a card
      datingSettings: expect.objectContaining({
        mode: null,
        agentOptIn: false,
      }),
      onboardingStep: 'gender',
    });
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('walks the setup screens in order, then reports done', async () => {
    expect((await me()).body.onboardingStep).toBe('gender');

    await patch('/me', { gender: 'woman' });
    expect((await me()).body.onboardingStep).toBe('interested_in');

    await patch('/me', { interestedIn: ['man'] });
    expect((await me()).body.onboardingStep).toBe('photo');

    await uploadPhoto(app, token);
    expect((await me()).body.onboardingStep).toBe('dating_mode');

    await patch('/me/dating-settings', {
      mode: 'agent',
      agentOptIn: true,
      agentConsentVersion: '2026-11-27',
    });
    const done = await me();
    expect(done.body.onboardingStep).toBe('done');
    expect(done.body.profile.status).toBe('complete');
  });

  it('401 without a token', async () => {
    await request(app.getHttpServer()).get('/me').expect(401);
  });
});
