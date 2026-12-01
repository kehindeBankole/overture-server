import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

type Person = { id: string; token: string };

describe('block and report (e2e)', () => {
  let app: INestApplication<App>;
  let ada: Person;
  let bo: Person;

  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });
  const feedIds = async (p: Person) =>
    (
      (await http().get('/discover').set(as(p)).expect(200)).body.cards as {
        userId: string;
      }[]
    ).map((c) => c.userId);
  const block = (from: Person, target: Person) =>
    http().post(`/people/${target.id}/block`).set(as(from));
  const report = (from: Person, target: Person, body: object) =>
    http().post(`/people/${target.id}/report`).set(as(from)).send(body);
  const sql = <T>(query: string, params: unknown[] = []) =>
    app.get(DataSource).query<T>(query, params);

  async function match(): Promise<string> {
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const res = await http()
      .post(`/discover/${bo.id}/like`)
      .set(as(ada))
      .expect(200);
    return res.body.matchId as string;
  }

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    ada = await onboardedUser(app, {
      email: 'ada@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
    bo = await onboardedUser(app, {
      email: 'bo@example.com',
      displayName: 'Bo',
      gender: 'man',
      interestedIn: ['woman'],
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('hides both people from each other everywhere, in both directions', async () => {
    expect(await feedIds(ada)).toContain(bo.id);
    await block(ada, bo).expect(204);

    for (const [viewer, other] of [
      [ada, bo],
      [bo, ada],
    ]) {
      expect(await feedIds(viewer)).not.toContain(other.id);
      await http().get(`/people/${other.id}`).set(as(viewer)).expect(404);
      await http()
        .post(`/discover/${other.id}/like`)
        .set(as(viewer))
        .expect(404);
    }
  });

  it('ends an active match for both, and keeps the messages', async () => {
    const matchId = await match();
    await http()
      .post(`/conversations/${matchId}/messages`)
      .set(as(bo))
      .send({ clientMessageId: randomUUID(), text: 'Hi' })
      .expect(201);

    await block(ada, bo).expect(204);

    for (const p of [ada, bo]) {
      expect(
        (await http().get('/matches').set(as(p)).expect(200)).body.matches,
      ).toEqual([]);
    }
    await http()
      .post(`/conversations/${matchId}/messages`)
      .set(as(bo))
      .send({ clientMessageId: randomUUID(), text: 'Hello?' })
      .expect(404);
    const [{ n }] = await sql<{ n: number }[]>(
      'SELECT count(*)::int AS n FROM messages',
    );
    expect(n).toBe(1);
  });

  it("hides the blocked person's like from the bell and the Home count", async () => {
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const home = async () =>
      (await http().get('/home').set(as(ada)).expect(200)).body;
    expect(await home()).toMatchObject({
      likesYouCount: 1,
      unreadNotifications: 1,
    });

    await block(ada, bo).expect(204);

    expect(await home()).toMatchObject({
      likesYouCount: 0,
      unreadNotifications: 0,
    });
    expect(
      (await http().get('/notifications').set(as(ada)).expect(200)).body
        .notifications,
    ).toEqual([]);
  });

  it('is idempotent and answers the same if they blocked you first', async () => {
    await block(bo, ada).expect(204);
    await block(ada, bo).expect(204);
    await block(ada, bo).expect(204);
    await block(ada, ada).expect(400);
    await http()
      .post(`/people/${randomUUID()}/block`)
      .set(as(ada))
      .expect(404);
  });

  it('lists blocked people, and unblocking brings them back to Discover but not the match', async () => {
    await match();
    await block(ada, bo).expect(204);

    const list = await http().get('/me/blocked').set(as(ada)).expect(200);
    expect(list.body.blocked).toEqual([
      {
        person: expect.objectContaining({ userId: bo.id, displayName: 'Bo' }),
        blockedAt: expect.any(String),
      },
    ]);
    expect(
      (await http().get('/me/blocked').set(as(bo)).expect(200)).body.blocked,
    ).toEqual([]);

    await http().delete(`/people/${bo.id}/block`).set(as(ada)).expect(204);
    await http().delete(`/people/${bo.id}/block`).set(as(ada)).expect(204);
    expect(
      (await http().get('/me/blocked').set(as(ada)).expect(200)).body.blocked,
    ).toEqual([]);
    // They had matched, and an ended match stays ended.
    expect(await feedIds(ada)).not.toContain(bo.id);
  });

  it('a like-back racing a block never leaves an active match', async () => {
    for (let i = 0; i < 10; i++) {
      await sql('TRUNCATE swipes, matches, blocks CASCADE');
      await http().post(`/discover/${bo.id}/like`).set(as(ada)).expect(200);
      await Promise.all([
        block(ada, bo).expect(204),
        http().post(`/discover/${ada.id}/like`).set(as(bo)),
      ]);
      const active = await sql<unknown[]>(
        'SELECT 1 FROM matches WHERE unmatched_at IS NULL',
      );
      expect(active).toEqual([]);
    }
  });

  it('unblocking someone you never matched puts them back in the feed', async () => {
    await block(ada, bo).expect(204);
    await http().delete(`/people/${bo.id}/block`).set(as(ada)).expect(204);
    expect(await feedIds(ada)).toContain(bo.id);
  });

  describe('report', () => {
    it('stores the report with a copy of the message, and blocks', async () => {
      const matchId = await match();
      const sent = await http()
        .post(`/conversations/${matchId}/messages`)
        .set(as(bo))
        .send({ clientMessageId: randomUUID(), text: 'Send me money' })
        .expect(201);

      await report(ada, bo, {
        reason: 'spam_or_scam',
        details: '  Asked for money on day one.  ',
        messageId: sent.body.message.id,
      }).expect(204);

      const [row] = await sql<Record<string, unknown>[]>(
        `SELECT reporter_id, reported_id, reason, details, message_text, status
           FROM reports`,
      );
      expect(row).toEqual({
        reporter_id: ada.id,
        reported_id: bo.id,
        reason: 'spam_or_scam',
        details: 'Asked for money on day one.',
        message_text: 'Send me money',
        status: 'open',
      });
      expect(await feedIds(bo)).not.toContain(ada.id);
    });

    it("rejects a message they didn't send you, and saves nothing", async () => {
      const matchId = await match();
      const mine = await http()
        .post(`/conversations/${matchId}/messages`)
        .set(as(ada))
        .send({ clientMessageId: randomUUID(), text: 'My own message' })
        .expect(201);

      for (const messageId of [mine.body.message.id, randomUUID()]) {
        const res = await report(ada, bo, {
          reason: 'offensive_messages',
          messageId,
        }).expect(400);
        expect(res.body.fields[0].path).toBe('messageId');
      }
      const [{ reports, blocks }] = await sql<
        { reports: number; blocks: number }[]
      >(
        `SELECT (SELECT count(*)::int FROM reports) AS reports,
                (SELECT count(*)::int FROM blocks)  AS blocks`,
      );
      expect({ reports, blocks }).toEqual({ reports: 0, blocks: 0 });
    });

    it('validates the reason and details', async () => {
      await report(ada, bo, { reason: 'boring' }).expect(400);
      await report(ada, bo, {
        reason: 'other',
        details: 'x'.repeat(1001),
      }).expect(400);
      await report(ada, bo, { reason: 'fake_profile' }).expect(204);
    });

    it('serves the reasons with their labels', async () => {
      const res = await http().get('/report-reasons').set(as(ada)).expect(200);
      expect(res.body.reasons).toContainEqual({
        key: 'harassment',
        label: 'Harassment or threats',
      });
      expect(res.body.reasons).toHaveLength(7);
    });
  });
});
