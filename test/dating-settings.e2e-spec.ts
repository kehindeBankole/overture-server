import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { createTestApp, registerUser, resetDatabase } from './helpers.js';

const CONSENT = '2026-11-27';

describe('/me/dating-settings (e2e)', () => {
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

  const get = () =>
    request(app.getHttpServer())
      .get('/me/dating-settings')
      .set('Authorization', `Bearer ${token}`);
  const patch = (body: object) =>
    request(app.getHttpServer())
      .patch('/me/dating-settings')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const rows = async () => {
    const [{ count }] = await app
      .get(DataSource)
      .query('SELECT count(*)::int AS count FROM dating_settings');
    return count as number;
  };

  it('returns safe defaults before anything is saved, without creating a row', async () => {
    const res = await get().expect(200);
    expect(res.body).toEqual({
      mode: null,
      agentOptIn: false,
      agentConsentAt: null,
      agentConsentVersion: null,
      sharedTopics: [],
      lookingFor: null,
    });
    expect(await rows()).toBe(0);
  });

  it('07 Discovery or Manual: the first save creates the row (upsert)', async () => {
    const res = await patch({ mode: 'discovery' }).expect(200);
    expect(res.body.mode).toBe('discovery');
    expect(await rows()).toBe(1);

    await patch({ mode: 'manual' }).expect(200); // second save updates, no second row
    expect(await rows()).toBe(1);
  });

  it('08 "Turn on my agent": consent + Agent mode in one request', async () => {
    const before = Date.now();
    const res = await patch({
      mode: 'agent',
      agentOptIn: true,
      agentConsentVersion: CONSENT,
    }).expect(200);
    expect(res.body).toMatchObject({
      mode: 'agent',
      agentOptIn: true,
      agentConsentVersion: CONSENT,
    });
    // Timestamp comes from the server's clock.
    expect(new Date(res.body.agentConsentAt).getTime()).toBeGreaterThanOrEqual(
      before - 1000,
    );
  });

  it('08 "Not now": Discovery mode, agent off', async () => {
    const res = await patch({ mode: 'discovery', agentOptIn: false }).expect(
      200,
    );
    expect(res.body).toMatchObject({ mode: 'discovery', agentOptIn: false });
  });

  it('09 boundaries: topics saved, other settings kept', async () => {
    await patch({
      mode: 'agent',
      agentOptIn: true,
      agentConsentVersion: CONSENT,
    }).expect(200);
    const res = await patch({ sharedTopics: ['job', 'family_plans'] }).expect(
      200,
    );
    expect(res.body).toMatchObject({
      mode: 'agent',
      agentOptIn: true,
      sharedTopics: ['job', 'family_plans'],
    });
  });

  describe('consent rules: agents act only with opt-in', () => {
    it('409 AGENT_CONSENT_REQUIRED for Agent mode without opt-in', async () => {
      const res = await patch({ mode: 'agent' }).expect(409);
      expect(res.body).toEqual({
        statusCode: 409,
        code: 'AGENT_CONSENT_REQUIRED',
        message: 'Turn on your agent before choosing Agent mode.',
      });
      expect(await rows()).toBe(0);
    });

    it('409 when turning consent off while still in Agent mode', async () => {
      await patch({
        mode: 'agent',
        agentOptIn: true,
        agentConsentVersion: CONSENT,
      }).expect(200);
      await patch({ agentOptIn: false }).expect(409);
    });

    it('turning consent off clears when and which version was agreed', async () => {
      await patch({ agentOptIn: true, agentConsentVersion: CONSENT }).expect(
        200,
      );
      const res = await patch({ agentOptIn: false }).expect(200);
      expect(res.body).toMatchObject({
        agentConsentAt: null,
        agentConsentVersion: null,
      });
    });

    it('opting in requires the current terms version', async () => {
      const missing = await patch({ agentOptIn: true }).expect(400);
      expect(missing.body.fields[0].path).toBe('agentConsentVersion');
      await patch({
        agentOptIn: true,
        agentConsentVersion: '2020-01-01',
      }).expect(400);
    });

    it('the client cannot send its own consent timestamp', async () => {
      const res = await patch({
        agentConsentAt: '2020-01-01T00:00:00Z',
      }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('the database itself refuses Agent mode without opt-in (last line of defence)', async () => {
      await patch({ mode: 'discovery' }).expect(200);
      await expect(
        app
          .get(DataSource)
          .query(
            `UPDATE dating_settings SET mode = 'agent', agent_opt_in = false`,
          ),
      ).rejects.toThrow(/agent_mode_requires_opt_in/);
    });
  });

  it('rejects unknown modes, unknown topics and duplicates', async () => {
    await patch({ mode: 'speed-dating' }).expect(400);
    await patch({ sharedTopics: ['salary'] }).expect(400);
    await patch({ sharedTopics: ['job', 'job'] }).expect(400);
  });

  it('each user has their own settings', async () => {
    await patch({ mode: 'manual' }).expect(200);
    const other = await registerUser(app, 'sam@example.com');
    const res = await request(app.getHttpServer())
      .get('/me/dating-settings')
      .set('Authorization', `Bearer ${other}`)
      .expect(200);
    expect(res.body.mode).toBeNull();
  });

  it('401 without a token', async () => {
    await request(app.getHttpServer()).get('/me/dating-settings').expect(401);
  });
});
