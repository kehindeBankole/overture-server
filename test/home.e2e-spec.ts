import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  createTestApp,
  onboardedUser,
  registerUser,
  resetDatabase,
} from './helpers.js';

type Person = { id: string; token: string };

describe('GET /home (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });
  const home = async (p: Person) =>
    (await http().get('/home').set(as(p)).expect(200)).body;
  const ada = () =>
    onboardedUser(app, {
      email: 'ada@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
  const man = (name: string) =>
    onboardedUser(app, {
      email: `${name.toLowerCase()}@example.com`,
      displayName: name,
      gender: 'man',
      interestedIn: ['woman'],
    });
  const like = (from: Person, to: Person) =>
    http().post(`/discover/${to.id}/like`).set(as(from)).expect(200);

  it('a brand-new user gets an empty Home with every nudge', async () => {
    expect(await home(await ada())).toEqual({
      displayName: 'Ada',
      mode: 'discovery',
      likesYouCount: 0,
      newMatches: [],
      unreadConversations: { count: 0, latest: [] },
      savedCount: 0,
      unreadNotifications: 0,
      profileGaps: ['prompts', 'interests', 'basics'],
    });
  });

  it('counts likes waiting in my feed, never who', async () => {
    const me = await ada();
    const bo = await man('Bo');
    const chidi = await man('Chidi');
    await like(bo, me);
    await like(chidi, me);
    const body = await home(me);
    expect(body.likesYouCount).toBe(2);
    expect(JSON.stringify(body)).not.toMatch(/Bo|Chidi/);

    // Once I decide on someone, they no longer count.
    await http().post(`/discover/${bo.id}/pass`).set(as(me)).expect(200);
    expect((await home(me)).likesYouCount).toBe(1);
  });

  it('shows new matches, unread chats and Saved', async () => {
    const me = await ada();
    const bo = await man('Bo');
    const chidi = await man('Chidi');
    const dayo = await man('Dayo');
    await like(bo, me);
    await like(me, bo); // match, no messages
    await like(chidi, me);
    const { body } = await like(me, chidi);
    await http()
      .post(`/conversations/${body.matchId}/messages`)
      .set(as(chidi))
      .send({ clientMessageId: randomUUID(), text: 'Hey Ada' })
      .expect(201);
    await http().post(`/discover/${dayo.id}/save`).set(as(me)).expect(200);

    const result = await home(me);
    expect(
      result.newMatches.map(
        (m: { person: { displayName: string } }) => m.person.displayName,
      ),
    ).toEqual(['Bo']);
    expect(result.unreadConversations).toEqual({
      count: 1,
      latest: [
        expect.objectContaining({
          unreadCount: 1,
          lastMessage: expect.objectContaining({ text: 'Hey Ada' }),
        }),
      ],
    });
    expect(result.savedCount).toBe(1);
  });

  it('drops a nudge once that section is filled', async () => {
    const me = await ada();
    await http()
      .patch('/me')
      .set(as(me))
      .send({ prompts: [{ promptId: 'green_flag', answer: 'Kindness' }] })
      .expect(200);
    expect((await home(me)).profileGaps).toEqual(['interests', 'basics']);
  });

  it('403 before setup is finished', async () => {
    const token = await registerUser(app, 'new@example.com');
    const res = await http()
      .get('/home')
      .set({ Authorization: `Bearer ${token}` })
      .expect(403);
    expect(res.body.code).toBe('ONBOARDING_INCOMPLETE');
  });
});
