import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

type Person = { id: string; token: string };

describe('in-app notifications (e2e)', () => {
  let app: INestApplication<App>;
  let ada: Person;
  let bo: Person;

  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });
  const inbox = async (p: Person) =>
    (await http().get('/notifications').set(as(p)).expect(200)).body;
  const act = (
    from: Person,
    to: Person,
    what: string,
    method: 'post' | 'delete' = 'post',
  ) => http()[method](`/discover/${to.id}/${what}`).set(as(from));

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

  it('a like waits for me as "someone likes you", never saying who', async () => {
    await act(bo, ada, 'like').expect(200);
    const body = await inbox(ada);
    expect(body).toEqual({
      notifications: [
        {
          id: expect.any(String),
          type: 'like_received',
          createdAt: expect.any(String),
          read: false,
        },
      ],
      unreadCount: 1,
      nextCursor: null,
    });
    expect(JSON.stringify(body)).not.toMatch(/Bo|bo@/);
  });

  it('liking twice (after an unlike) gives one notification, not two', async () => {
    await act(bo, ada, 'like').expect(200);
    await act(bo, ada, 'like', 'delete').expect(204);
    await act(bo, ada, 'like').expect(200);
    expect((await inbox(ada)).notifications).toHaveLength(1);
  });

  it('disappears if they unlike, or once I have decided on them', async () => {
    await act(bo, ada, 'like').expect(200);
    await act(bo, ada, 'like', 'delete').expect(204);
    expect(await inbox(ada)).toMatchObject({
      notifications: [],
      unreadCount: 0,
    });

    await act(bo, ada, 'like').expect(200);
    await act(ada, bo, 'pass').expect(200);
    expect((await inbox(ada)).notifications).toEqual([]);
  });

  it('the person who liked first gets "you matched" with who it is', async () => {
    await act(bo, ada, 'like').expect(200);
    const { body } = await act(ada, bo, 'like').expect(200);
    const boInbox = await inbox(bo);
    expect(boInbox.notifications).toEqual([
      {
        id: expect.any(String),
        type: 'new_match',
        createdAt: expect.any(String),
        read: false,
        matchId: body.matchId,
        person: expect.objectContaining({ displayName: 'Ada' }),
      },
    ]);
    // Ada saw the match in her own response; her "someone likes you" is resolved.
    expect((await inbox(ada)).notifications).toEqual([]);
  });

  it('an unmatch removes the match notification', async () => {
    await act(bo, ada, 'like').expect(200);
    const { body } = await act(ada, bo, 'like').expect(200);
    await http().delete(`/matches/${body.matchId}`).set(as(ada)).expect(204);
    expect((await inbox(bo)).notifications).toEqual([]);
  });

  it('opening the list marks all read, and Home shows the badge', async () => {
    await act(bo, ada, 'like').expect(200);
    expect(
      (await http().get('/home').set(as(ada))).body.unreadNotifications,
    ).toBe(1);
    await http().post('/notifications/read').set(as(ada)).expect(204);
    const after = await inbox(ada);
    expect(after.unreadCount).toBe(0);
    expect(after.notifications[0].read).toBe(true);
    expect(
      (await http().get('/home').set(as(ada))).body.unreadNotifications,
    ).toBe(0);
  });
});
