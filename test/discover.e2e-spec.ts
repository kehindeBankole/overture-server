import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  createTestApp,
  onboardedUser,
  registerUser,
  resetDatabase,
} from './helpers.js';

type Person = Parameters<typeof onboardedUser>[1];

describe('GET /discover (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterEach(async () => {
    await app.close();
  });

  const feed = (token: string, status = 200) =>
    request(app.getHttpServer())
      .get('/discover')
      .set('Authorization', `Bearer ${token}`)
      .expect(status);
  const namesIn = async (token: string) =>
    ((await feed(token)).body.cards as { displayName: string }[]).map(
      (card) => card.displayName,
    );

  // Most tests look at Ada's feed: a woman in Nigeria, interested in men.
  const ada = () =>
    onboardedUser(app, {
      email: 'ada@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
  // A man in Nigeria interested in women: fits Ada both ways unless a test changes that.
  const man = (displayName: string, extra: Partial<Person> = {}) =>
    onboardedUser(app, {
      email: `${displayName.toLowerCase()}@example.com`,
      displayName,
      gender: 'man',
      interestedIn: ['woman'],
      ...extra,
    });

  it('needs a finished setup first', async () => {
    const token = await registerUser(app, 'new@example.com');
    const res = await feed(token, 403);
    expect(res.body.code).toBe('ONBOARDING_INCOMPLETE');
  });

  it('shows a person who fits, and never yourself', async () => {
    const { token } = await ada();
    await man('Bo');
    expect(await namesIn(token)).toEqual(['Bo']);
  });

  it('needs interest both ways', async () => {
    const { token } = await ada();
    await man('Chidi', { interestedIn: ['man'] }); // he isn't interested in women
    await man('Dayo', { gender: 'non_binary' }); // not a gender Ada is interested in
    expect(await namesIn(token)).toEqual([]);
  });

  it('only shows people in the same country', async () => {
    const { token } = await ada();
    await man('Emeka', { country: 'GH' });
    expect(await namesIn(token)).toEqual([]);
  });

  it('hides people who have not finished setup', async () => {
    const { token } = await ada();
    await registerUser(app, 'halfway@example.com'); // registered, no gender or mode
    expect(await namesIn(token)).toEqual([]);
  });

  it('shows newest profiles first', async () => {
    const { token } = await ada();
    await man('Femi');
    await man('Gbenga');
    expect(await namesIn(token)).toEqual(['Gbenga', 'Femi']);
  });

  it('sends age, never date of birth or email', async () => {
    const { token } = await ada();
    await man('Ike', {
      dateOfBirth: '1990-01-01',
      profile: { bio: 'Jollof judge' },
    });
    const [card] = (await feed(token)).body.cards;
    expect(card).toEqual({
      userId: expect.any(String),
      displayName: 'Ike',
      age: expect.any(Number),
      gender: 'man',
      bio: 'Jollof judge',
      photoUrl: expect.stringContaining('/files?'),
      photos: [card.photoUrl],
      reasons: [],
      // Optional details, all unanswered (null / empty = hidden on the profile).
      relationshipGoal: null,
      heightCm: null,
      jobTitle: null,
      education: null,
      hometown: null,
      area: null,
      languages: [],
      religion: null,
      drinking: null,
      smoking: null,
      hasChildren: null,
      familyPlans: null,
      interests: [],
      prompts: [],
    });
    expect(card.age).toBeGreaterThanOrEqual(36);
    // Never: email, date of birth, or who they are interested in.
    expect(JSON.stringify(card)).not.toMatch(/1990|@example|interestedIn/);
  });

  it('hides gender on the card when they chose to hide it', async () => {
    const { token } = await ada();
    await man('Jide', { profile: { showGenderOnProfile: false } });
    const [card] = (await feed(token)).body.cards;
    expect(card.gender).toBeNull();
  });

  describe('like and pass', () => {
    const decide = (
      token: string,
      userId: string,
      decision: 'like' | 'pass',
      status = 200,
    ) =>
      request(app.getHttpServer())
        .post(`/discover/${userId}/${decision}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(status);
    const sql = (query: string, params: unknown[] = []) =>
      app.get(DataSource).query(query, params);

    it('a one-way like is not a match, and that person leaves the feed', async () => {
      const me = await ada();
      const bo = await man('Bo');
      const res = await decide(me.token, bo.id, 'like');
      expect(res.body).toEqual({ matched: false });
      expect(await namesIn(me.token)).toEqual([]);
    });

    it('liking someone who liked you is a match, returned at once', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await decide(bo.token, me.id, 'like');
      const res = await decide(me.token, bo.id, 'like');
      expect(res.body).toEqual({ matched: true, matchId: expect.any(String) });

      // Liking again is safe: same match, no second row.
      const again = await decide(me.token, bo.id, 'like');
      expect(again.body.matchId).toBe(res.body.matchId);
      expect(await sql('SELECT id FROM matches')).toHaveLength(1);
    });

    it('a pass hides the person, then brings them back after 30 days', async () => {
      const me = await ada();
      const bo = await man('Bo');
      expect(await decide(me.token, bo.id, 'pass')).toHaveProperty('body', {
        ok: true,
      });
      expect(await namesIn(me.token)).toEqual([]);

      await sql(
        "UPDATE swipes SET decided_at = now() - interval '31 days' WHERE target_id = $1",
        [bo.id],
      );
      expect(await namesIn(me.token)).toEqual(['Bo']);
    });

    it('a pass is not a like: no match even if they liked you', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await decide(bo.token, me.id, 'like');
      await decide(me.token, bo.id, 'pass');
      expect(await sql('SELECT id FROM matches')).toHaveLength(0);
    });

    it('404 for anyone the feed would not show: yourself, another country, nobody', async () => {
      const me = await ada();
      const kofi = await man('Kofi', { country: 'GH' });
      for (const id of [
        me.id,
        kofi.id,
        '00000000-0000-4000-8000-000000000000',
      ]) {
        const res = await decide(me.token, id, 'like', 404);
        expect(res.body.code).toBe('NOT_FOUND');
      }
    });

    it('400 for an id that is not a uuid', async () => {
      const me = await ada();
      await decide(me.token, 'not-a-uuid', 'like', 400);
    });

    it('two people liking each other at the same moment make exactly one match', async () => {
      // 20 couples, each pair of likes sent at the same time. Without the pair lock in
      // DiscoverRepository.like, some couples end with no match at all.
      const couples = await Promise.all(
        Array.from({ length: 20 }, async (_, i) => {
          const woman = await onboardedUser(app, {
            email: `w${i}@example.com`,
            gender: 'woman',
            interestedIn: ['man'],
          });
          const guy = await man(`M${i}`);
          return { woman, guy };
        }),
      );
      const results = await Promise.all(
        couples.map(({ woman, guy }) =>
          Promise.all([
            decide(woman.token, guy.id, 'like'),
            decide(guy.token, woman.id, 'like'),
          ]),
        ),
      );

      expect(await sql('SELECT id FROM matches')).toHaveLength(20);
      for (const pair of results) {
        // Exactly one of the two requests saw the other's like and made the match.
        expect(pair.filter((res) => res.body.matched)).toHaveLength(1);
      }
    });
  });

  describe('save for later', () => {
    const act = (
      method: 'post' | 'delete',
      token: string,
      userId: string,
      status: number,
    ) =>
      request(app.getHttpServer())
        [method](`/discover/${userId}/save`)
        .set('Authorization', `Bearer ${token}`)
        .expect(status);
    const savedNames = async (token: string) =>
      (
        (
          await request(app.getHttpServer())
            .get('/discover/saved')
            .set('Authorization', `Bearer ${token}`)
            .expect(200)
        ).body.saved as { person: { displayName: string } }[]
      ).map((entry) => entry.person.displayName);

    it('moves the person from the feed into Saved, privately', async () => {
      const me = await ada();
      const bo = await man('Bo');
      expect((await act('post', me.token, bo.id, 200)).body).toEqual({
        ok: true,
      });
      expect(await namesIn(me.token)).toEqual([]);
      expect(await savedNames(me.token)).toEqual(['Bo']);
      // Bo is not told and sees nothing: no match, nothing in his matches.
      const matches = await request(app.getHttpServer())
        .get('/matches')
        .set('Authorization', `Bearer ${bo.token}`)
        .expect(200);
      expect(matches.body.matches).toEqual([]);
    });

    it('saved entries carry the full card and when it was saved', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await act('post', me.token, bo.id, 200);
      const { body } = await request(app.getHttpServer())
        .get('/discover/saved')
        .set('Authorization', `Bearer ${me.token}`)
        .expect(200);
      expect(body.saved[0]).toEqual({
        savedAt: expect.any(String),
        person: expect.objectContaining({
          userId: bo.id,
          displayName: 'Bo',
          photoUrl: expect.stringContaining('/files?'),
        }),
      });
    });

    it('liking someone from Saved works as usual and empties the entry', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await request(app.getHttpServer())
        .post(`/discover/${me.id}/like`)
        .set('Authorization', `Bearer ${bo.token}`)
        .expect(200);
      await act('post', me.token, bo.id, 200);
      const like = await request(app.getHttpServer())
        .post(`/discover/${bo.id}/like`)
        .set('Authorization', `Bearer ${me.token}`)
        .expect(200);
      expect(like.body.matched).toBe(true);
      expect(await savedNames(me.token)).toEqual([]);
    });

    it('removing from Saved puts them back in the feed', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await act('post', me.token, bo.id, 200);
      await act('delete', me.token, bo.id, 204);
      expect(await savedNames(me.token)).toEqual([]);
      expect(await namesIn(me.token)).toEqual(['Bo']);
    });

    it('someone who becomes unavailable drops out of Saved', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await act('post', me.token, bo.id, 200);
      await request(app.getHttpServer())
        .patch('/me')
        .set('Authorization', `Bearer ${bo.token}`)
        .send({ country: 'GH' })
        .expect(200);
      expect(await savedNames(me.token)).toEqual([]);
    });

    it('stops at 50 saved', async () => {
      const me = await ada();
      const bo = await man('Bo');
      // Inserted in SQL because signing up 50 users through the API is slow. Each is
      // fully set up (profile, mode, photo row), so each counts toward the limit.
      const db = app.get(DataSource);
      await db.query(
        `WITH people AS (
           INSERT INTO users (email, display_name, date_of_birth, gender, interested_in,
                              country, profile_status)
           SELECT 'filler' || n || '@example.com', 'Filler', '1990-01-01', 'man',
                  '{woman}', 'NG', 'complete'
             FROM generate_series(1, 50) AS n
           RETURNING id
         ), settings AS (
           INSERT INTO dating_settings (user_id, mode) SELECT id, 'manual' FROM people
         ), photos AS (
           INSERT INTO photos (id, user_id, storage_key, position, width, height)
           SELECT gen_random_uuid(), id, 'none.jpg', 0, 10, 10 FROM people
         )
         INSERT INTO swipes (swiper_id, target_id, decision, decided_at)
         SELECT $1, id, 'save', now() FROM people`,
        [me.id],
      );
      expect(
        (
          await request(app.getHttpServer())
            .get('/discover/saved')
            .set('Authorization', `Bearer ${me.token}`)
            .expect(200)
        ).body,
      ).toMatchObject({ limit: 50, saved: expect.any(Array) });
      const res = await act('post', me.token, bo.id, 409);
      expect(res.body.code).toBe('SAVED_LIMIT_REACHED');
    });
  });

  describe('see people you passed (12 Discover - Empty)', () => {
    const decide = (token: string, userId: string, decision: string) =>
      request(app.getHttpServer())
        .post(`/discover/${userId}/${decision}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    const reset = (token: string) =>
      request(app.getHttpServer())
        .post('/discover/passes/reset')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

    it('counts passes, then brings only passed people back', async () => {
      const me = await ada();
      const bo = await man('Bo');
      const chidi = await man('Chidi');
      const dayo = await man('Dayo');
      await decide(me.token, bo.id, 'pass');
      await decide(me.token, chidi.id, 'like');
      await decide(me.token, dayo.id, 'save');

      const empty = (await feed(me.token)).body;
      expect(empty).toMatchObject({ cards: [], passedCount: 1 });

      const res = await reset(me.token);
      expect(
        res.body.cards.map((c: { displayName: string }) => c.displayName),
      ).toEqual(['Bo']);
      expect(res.body.passedCount).toBe(0);
      // Liked Chidi stays out; saved Dayo stays in Saved.
      const saved = await request(app.getHttpServer())
        .get('/discover/saved')
        .set('Authorization', `Bearer ${me.token}`)
        .expect(200);
      expect(saved.body.saved).toHaveLength(1);
    });

    it('passing again after a reset hides them again', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await decide(me.token, bo.id, 'pass');
      await reset(me.token);
      await decide(me.token, bo.id, 'pass');
      expect((await feed(me.token)).body).toMatchObject({
        cards: [],
        passedCount: 1,
      });
    });

    it('does not count passes on people who are no longer visible', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await decide(me.token, bo.id, 'pass');
      await request(app.getHttpServer())
        .patch('/me')
        .set('Authorization', `Bearer ${bo.token}`)
        .send({ country: 'GH' })
        .expect(200);
      expect((await feed(me.token)).body.passedCount).toBe(0);
    });
  });

  describe('likes sent and unlike', () => {
    const http = () => request(app.getHttpServer());
    const like = (token: string, id: string) =>
      http()
        .post(`/discover/${id}/like`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    const likesOf = async (token: string) =>
      (
        (
          await http()
            .get('/discover/likes')
            .set('Authorization', `Bearer ${token}`)
            .expect(200)
        ).body.likes as { person: { displayName: string } }[]
      ).map((l) => l.person.displayName);
    const unlike = (token: string, id: string, status: number) =>
      http()
        .delete(`/discover/${id}/like`)
        .set('Authorization', `Bearer ${token}`)
        .expect(status);

    it('lists pending likes newest first, not matches', async () => {
      const me = await ada();
      const bo = await man('Bo');
      const chidi = await man('Chidi');
      const dayo = await man('Dayo');
      await like(me.token, bo.id);
      await like(me.token, chidi.id);
      await like(dayo.token, me.id);
      await like(me.token, dayo.id); // a match: not a pending like
      expect(await likesOf(me.token)).toEqual(['Chidi', 'Bo']);
      const { body } = await http()
        .get('/discover/likes')
        .set('Authorization', `Bearer ${me.token}`);
      expect(body.likes[0]).toEqual({
        likedAt: expect.any(String),
        person: expect.objectContaining({ displayName: 'Chidi' }),
      });
    });

    it('unlike turns it into a pass: gone from likes, hidden, then back via reset', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await like(me.token, bo.id);
      await unlike(me.token, bo.id, 204);
      expect(await likesOf(me.token)).toEqual([]);
      expect((await feed(me.token)).body).toMatchObject({
        cards: [],
        passedCount: 1,
      });

      // If Bo likes Ada now, it is not a match: her like is gone.
      const res = await like(bo.token, me.id);
      expect(res.body).toEqual({ matched: false });
    });

    it('a match cannot be unliked (that is Unmatch)', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await like(bo.token, me.id);
      await like(me.token, bo.id);
      const res = await unlike(me.token, bo.id, 409);
      expect(res.body.code).toBe('ALREADY_MATCHED');
    });

    it('unlike is idempotent, and Undo is just a like', async () => {
      const me = await ada();
      const bo = await man('Bo');
      await like(me.token, bo.id);
      await unlike(me.token, bo.id, 204);
      await unlike(me.token, bo.id, 204); // repeat: still fine
      await like(me.token, bo.id); // Undo
      expect(await likesOf(me.token)).toEqual(['Bo']);
    });

    it('pages 30 at a time with a total', async () => {
      const me = await ada();
      for (const name of ['Bo', 'Chidi', 'Dayo']) {
        await like(me.token, (await man(name)).id);
      }
      const first = await http()
        .get('/discover/likes?limit=2')
        .set('Authorization', `Bearer ${me.token}`)
        .expect(200);
      expect(first.body.total).toBe(3);
      expect(
        first.body.likes.map(
          (l: { person: { displayName: string } }) => l.person.displayName,
        ),
      ).toEqual(['Dayo', 'Chidi']);
      const second = await http()
        .get(`/discover/likes?limit=2&before=${first.body.nextCursor}`)
        .set('Authorization', `Bearer ${me.token}`)
        .expect(200);
      expect(
        second.body.likes.map(
          (l: { person: { displayName: string } }) => l.person.displayName,
        ),
      ).toEqual(['Bo']);
      expect(second.body.nextCursor).toBeNull();
    });

    it('unlike racing their like: exactly one wins, never both', async () => {
      for (let round = 0; round < 10; round++) {
        await resetDatabase(app);
        const me = await ada();
        const bo = await man('Bo');
        await like(me.token, bo.id);
        const [unliked, theirLike] = await Promise.all([
          http()
            .delete(`/discover/${bo.id}/like`)
            .set('Authorization', `Bearer ${me.token}`),
          http()
            .post(`/discover/${me.id}/like`)
            .set('Authorization', `Bearer ${bo.token}`),
        ]);
        const matched = theirLike.body.matched === true;
        // Unlike first → no match; their like first → unlike refused with 409.
        expect(unliked.status).toBe(matched ? 409 : 204);
      }
    });
  });
});
