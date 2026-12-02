import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import type {
  RankedCandidate,
  Ranker,
  RankingRequest,
} from '../src/recommendations/ranker.js';
import { RecommendationsService } from '../src/recommendations/recommendations.service.js';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

type Person = { id: string; token: string };

// Ranks candidates in reverse of the order it receives them, which is newest first,
// so a ranked feed is easy to tell from an unranked one.
class FakeRanker implements Ranker {
  readonly enabled = true;
  readonly model = 'fake-model';
  requests: RankingRequest[] = [];
  failWith: Error | null = null;

  rank(request: RankingRequest): Promise<RankedCandidate[]> {
    this.requests.push(request);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve(
      [...request.candidates]
        .reverse()
        .map(({ ref }) => ({ ref, reasons: [`AI reason for ${ref}`] })),
    );
  }
}

describe('AI-ranked Discovery feed (e2e)', () => {
  let app: INestApplication<App>;
  let ranker: FakeRanker;
  let ada: Person;
  let bo: Person;
  let chidi: Person;
  let dayo: Person;

  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });
  const feed = async (p: Person) =>
    (await http().get('/discover').set(as(p)).expect(200)).body.cards as {
      userId: string;
      reasons: string[];
    }[];
  const feedIds = async (p: Person) => (await feed(p)).map((c) => c.userId);
  const runDue = () => app.get(RecommendationsService).runDue();
  const sql = <T>(query: string, params: unknown[] = []) =>
    app.get(DataSource).query<T>(query, params);

  beforeEach(async () => {
    ranker = new FakeRanker();
    app = await createTestApp({ ranker });
    await resetDatabase(app);
    const man = (email: string, displayName: string) =>
      onboardedUser(app, {
        email,
        displayName,
        gender: 'man',
        interestedIn: ['woman'],
        profile: { religion: 'christian' },
      });
    ada = await onboardedUser(app, {
      email: 'ada@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
    bo = await man('bo@example.com', 'Bo');
    chidi = await man('chidi@example.com', 'Chidi');
    dayo = await man('dayo@example.com', 'Dayo');
    // Sign-up queued a run for everyone; start each test with only Ada's own.
    await sql('DELETE FROM recommendation_runs');
  });

  afterEach(async () => {
    await app.close();
  });

  it("shows newest first until ranked, then the AI's order and reasons", async () => {
    expect(await feedIds(ada)).toEqual([dayo.id, chidi.id, bo.id]);

    await runDue(); // the feed asked for a run

    const cards = await feed(ada);
    expect(cards.map((c) => c.userId)).toEqual([bo.id, chidi.id, dayo.id]);
    expect(cards[0].reasons).toEqual(['AI reason for p3']);
  });

  it('sends no names, ids or religion, and includes what the viewer wants', async () => {
    await http()
      .patch('/me/dating-settings')
      .set(as(ada))
      .send({ lookingFor: 'Someone kind who loves jazz' })
      .expect(200);
    await runDue();

    const sent = ranker.requests.at(-1)!;
    expect(sent.viewer.lookingFor).toBe('Someone kind who loves jazz');
    expect(sent.candidates.map((c) => c.ref)).toEqual(['p1', 'p2', 'p3']);
    const text = JSON.stringify(sent);
    for (const leak of [bo.id, 'Bo', 'bo@example.com', 'Christian', 'Ada']) {
      expect(text).not.toContain(leak);
    }
  });

  it('never shows a ranked person who is no longer eligible', async () => {
    await feed(ada);
    await runDue();
    await http().post(`/people/${bo.id}/block`).set(as(ada)).expect(204);
    expect(await feedIds(ada)).toEqual([chidi.id, dayo.id]);
  });

  it('Manual mode ignores the ranking and gets no reasons', async () => {
    await feed(ada);
    await runDue();
    await http()
      .patch('/me/dating-settings')
      .set(as(ada))
      .send({ mode: 'manual' })
      .expect(200);

    const cards = await feed(ada);
    expect(cards.map((c) => c.userId)).toEqual([dayo.id, chidi.id, bo.id]);
    expect(cards.every((c) => c.reasons.length === 0)).toBe(true);

    await sql('UPDATE recommendation_runs SET finished_at = NULL');
    const before = ranker.requests.length;
    await runDue();
    expect(ranker.requests).toHaveLength(before);
  });

  it('a failed run keeps the feed newest first, records why, and retries later', async () => {
    ranker.failWith = new Error('overloaded');
    await feed(ada);
    await runDue();

    expect(await feedIds(ada)).toEqual([dayo.id, chidi.id, bo.id]);
    const [run] = await sql<{ error: string; requested_at: Date | null }[]>(
      'SELECT error, requested_at FROM recommendation_runs WHERE user_id = $1',
      [ada.id],
    );
    // Reading the feed again asked for a retry, which waits out the cooldown.
    expect(run.error).toBe('Error: overloaded');
    expect(run.requested_at).not.toBeNull();
  });

  it('asks for a new ranking when the profile changes, at most once per cooldown', async () => {
    await feed(ada);
    await runDue();
    const calls = ranker.requests.length;

    await http().patch('/me').set(as(ada)).send({ bio: 'New bio' }).expect(200);
    await runDue();
    expect(ranker.requests).toHaveLength(calls); // ran moments ago

    await sql(
      "UPDATE recommendation_runs SET finished_at = now() - interval '6 minutes'",
    );
    await runDue();
    expect(ranker.requests).toHaveLength(calls + 1);
  });

  it('keeps "looking for" private and limited to 300 characters', async () => {
    await http()
      .patch('/me/dating-settings')
      .set(as(ada))
      .send({ lookingFor: 'x'.repeat(301) })
      .expect(400);
    await http()
      .patch('/me/dating-settings')
      .set(as(ada))
      .send({ lookingFor: '  A Lagos foodie  ' })
      .expect(200);

    const me = await http().get('/me').set(as(ada)).expect(200);
    expect(me.body.datingSettings.lookingFor).toBe('A Lagos foodie');
    const seenByBo = await http().get(`/people/${ada.id}`).set(as(bo));
    expect(JSON.stringify(seenByBo.body)).not.toContain('Lagos foodie');

    for (const clear of ['   ', '', null]) {
      const res = await http()
        .patch('/me/dating-settings')
        .set(as(ada))
        .send({ lookingFor: clear })
        .expect(200);
      expect(res.body.lookingFor).toBeNull();
    }
  });
  it('re-ranks overnight only people who swiped in the last week', async () => {
    await feed(ada);
    await runDue();
    const yesterday = () =>
      sql(
        "UPDATE recommendation_runs SET finished_at = now() - interval '21 hours'",
      );
    const nightly = () => app.get(RecommendationsService).nightly();
    const requested = async () =>
      (
        await sql<{ requested_at: Date | null }[]>(
          'SELECT requested_at FROM recommendation_runs WHERE user_id = $1',
          [ada.id],
        )
      )[0].requested_at;

    await yesterday();
    await nightly();
    expect(await requested()).toBeNull();

    await http().post(`/discover/${bo.id}/pass`).set(as(ada)).expect(200);
    await nightly();
    expect(await requested()).not.toBeNull();
  });
});
