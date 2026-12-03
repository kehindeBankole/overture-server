import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

type Person = { id: string; token: string };

describe('chat (e2e)', () => {
  let app: INestApplication<App>;
  let ada: Person;
  let bo: Person;
  let matchId: string;

  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });
  const send = (from: Person, text: string, clientMessageId = randomUUID()) =>
    http()
      .post(`/conversations/${matchId}/messages`)
      .set(as(from))
      .send({ clientMessageId, text });
  const conversations = async (p: Person) =>
    (await http().get('/conversations').set(as(p)).expect(200)).body;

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
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const res = await http()
      .post(`/discover/${bo.id}/like`)
      .set(as(ada))
      .expect(200);
    matchId = res.body.matchId;
  });

  afterEach(async () => {
    await app.close();
  });

  it('a new match is listed under "New matches" for both, with no messages', async () => {
    const mine = await conversations(ada);
    expect(mine).toEqual({
      newMatches: [
        {
          matchId,
          source: 'discover',
          matchedAt: expect.any(String),
          person: expect.objectContaining({ displayName: 'Bo' }),
        },
      ],
      conversations: [],
      totalUnread: 0,
    });
    expect((await conversations(bo)).newMatches[0].person.displayName).toBe(
      'Ada',
    );
  });

  it('sending moves it to conversations, with last message and unread count', async () => {
    const clientMessageId = randomUUID();
    const res = await send(
      ada,
      '  Hi Bo! Jollof debate?  ',
      clientMessageId,
    ).expect(201);
    expect(res.body.message).toEqual({
      id: expect.any(String),
      text: 'Hi Bo! Jollof debate?', // trimmed
      fromMe: true,
      sentAt: expect.any(String),
      clientMessageId,
      replyTo: null,
      reactions: [],
    });

    const boSees = await conversations(bo);
    expect(boSees.newMatches).toEqual([]);
    expect(boSees.conversations).toEqual([
      {
        matchId,
        source: 'discover',
        person: expect.objectContaining({ displayName: 'Ada' }),
        lastMessage: expect.objectContaining({
          text: 'Hi Bo! Jollof debate?',
          fromMe: false,
          clientMessageId: null, // only the sender sees their own id
        }),
        unreadCount: 1,
      },
    ]);
    expect(boSees.totalUnread).toBe(1);
    expect((await conversations(ada)).conversations[0].unreadCount).toBe(0);
  });

  it('a retry with the same clientMessageId stores one message', async () => {
    const id = randomUUID();
    const first = await send(ada, 'Hello', id).expect(201);
    const again = await send(ada, 'Hello', id).expect(201);
    expect(again.body.message.id).toBe(first.body.message.id);
    const [{ n }] = await app
      .get(DataSource)
      .query('SELECT count(*)::int AS n FROM messages');
    expect(n).toBe(1);
  });

  it('marking read clears the unread count', async () => {
    await send(ada, 'One').expect(201);
    await send(ada, 'Two').expect(201);
    expect((await conversations(bo)).totalUnread).toBe(2);
    await http().post(`/conversations/${matchId}/read`).set(as(bo)).expect(204);
    expect((await conversations(bo)).totalUnread).toBe(0);
  });

  it('history is newest first and pages with a cursor', async () => {
    for (const text of ['m1', 'm2', 'm3', 'm4', 'm5']) {
      await send(text === 'm3' ? bo : ada, text).expect(201);
    }
    const page1 = await http()
      .get(`/conversations/${matchId}/messages?limit=2`)
      .set(as(ada))
      .expect(200);
    expect(page1.body.messages.map((m: { text: string }) => m.text)).toEqual([
      'm5',
      'm4',
    ]);
    const page2 = await http()
      .get(
        `/conversations/${matchId}/messages?limit=2&before=${page1.body.nextCursor}`,
      )
      .set(as(ada))
      .expect(200);
    expect(
      page2.body.messages.map((m: { text: string; fromMe: boolean }) => [
        m.text,
        m.fromMe,
      ]),
    ).toEqual([
      ['m3', false],
      ['m2', true],
    ]);
    const page3 = await http()
      .get(
        `/conversations/${matchId}/messages?limit=2&before=${page2.body.nextCursor}`,
      )
      .set(as(ada))
      .expect(200);
    expect(page3.body.messages.map((m: { text: string }) => m.text)).toEqual([
      'm1',
    ]);
    expect(page3.body.nextCursor).toBeNull();
  });

  it('only the two matched people can read or write', async () => {
    const eve = await onboardedUser(app, {
      email: 'eve@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
    await send(eve, 'Intruder').expect(404);
    await http()
      .get(`/conversations/${matchId}/messages`)
      .set(as(eve))
      .expect(404);
  });

  it('validates the text', async () => {
    const empty = await send(ada, '   ').expect(400);
    expect(empty.body.fields).toEqual([
      { path: 'text', message: 'Write a message.' },
    ]);
    await send(ada, 'x'.repeat(1001)).expect(400);
  });

  it('unmatch hides the chat for both at once, and keeps the messages hidden', async () => {
    await send(ada, 'Hi').expect(201);
    await http().delete(`/matches/${matchId}`).set(as(bo)).expect(204);

    for (const p of [ada, bo]) {
      expect(await conversations(p)).toEqual({
        newMatches: [],
        conversations: [],
        totalUnread: 0,
      });
      const matches = await http().get('/matches').set(as(p)).expect(200);
      expect(matches.body.matches).toEqual([]);
    }
    await send(ada, 'Still there?').expect(404);
    await http().get(`/people/${bo.id}`).set(as(ada)).expect(404);
    // Liking again can't create a new match with someone you unmatched.
    await http().post(`/discover/${bo.id}/like`).set(as(ada)).expect(404);
    // Kept for 30 days for safety review.
    const [{ n }] = await app
      .get(DataSource)
      .query('SELECT count(*)::int AS n FROM messages');
    expect(n).toBe(1);
    await http().delete(`/matches/${matchId}`).set(as(ada)).expect(404);
  });

  describe('replies and tapbacks', () => {
    const react = (p: Person, messageId: string, reaction: string) =>
      http()
        .post(`/conversations/${matchId}/messages/${messageId}/reaction`)
        .set(as(p))
        .send({ reaction });
    const history = async (p: Person) =>
      (
        await http()
          .get(`/conversations/${matchId}/messages`)
          .set(as(p))
          .expect(200)
      ).body.messages;

    it('a reply carries a short quote, from each side', async () => {
      const original = (await send(ada, 'x'.repeat(150)).expect(201)).body
        .message;
      const res = await http()
        .post(`/conversations/${matchId}/messages`)
        .set(as(bo))
        .send({
          clientMessageId: randomUUID(),
          text: 'Ha!',
          replyToMessageId: original.id,
        })
        .expect(201);
      expect(res.body.message.replyTo).toEqual({
        messageId: original.id,
        fromMe: false, // Bo is quoting Ada
        text: 'x'.repeat(100),
      });
      const [latest] = await history(ada);
      expect(latest.replyTo).toMatchObject({
        messageId: original.id,
        fromMe: true,
      });
      expect(latest.reactions).toEqual([]);
    });

    it('cannot reply to a message from another chat', async () => {
      const res = await http()
        .post(`/conversations/${matchId}/messages`)
        .set(as(ada))
        .send({
          clientMessageId: randomUUID(),
          text: 'Hi',
          replyToMessageId: randomUUID(),
        })
        .expect(400);
      expect(res.body.fields[0].path).toBe('replyToMessageId');
    });

    it('one tapback per person: set, replace, then remove by sending it again', async () => {
      const msg = (await send(ada, 'Jollof tonight?').expect(201)).body.message;
      expect((await react(bo, msg.id, 'heart').expect(200)).body).toEqual({
        messageId: msg.id,
        reactions: [{ reaction: 'heart', fromMe: true }],
      });
      await react(bo, msg.id, 'haha').expect(200); // replaces
      await react(ada, msg.id, 'emphasis').expect(200);
      const [fromAda] = await history(ada);
      expect(fromAda.reactions).toEqual([
        { reaction: 'haha', fromMe: false },
        { reaction: 'emphasis', fromMe: true },
      ]);
      await react(bo, msg.id, 'haha').expect(200); // same again → removed
      const [after] = await history(ada);
      expect(after.reactions).toEqual([{ reaction: 'emphasis', fromMe: true }]);
    });

    it('rejects unknown reactions and strangers', async () => {
      const msg = (await send(ada, 'Hi').expect(201)).body.message;
      await react(bo, msg.id, 'fire').expect(400);
      const eve = await onboardedUser(app, {
        email: 'eve@example.com',
        gender: 'woman',
        interestedIn: ['man'],
      });
      await react(eve, msg.id, 'heart').expect(404);
    });
  });
});
