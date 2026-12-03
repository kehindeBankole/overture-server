import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { WebSocket } from 'ws';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

type Person = { id: string; token: string };
interface Received {
  event: string;
  data: Record<string, unknown>;
}

describe('realtime /ws (e2e)', () => {
  let app: INestApplication<App>;
  let url: string;
  const sockets: WebSocket[] = [];

  beforeEach(async () => {
    app = await createTestApp();
    await app.listen(0); // a real port: WebSockets need a listening server
    const server = app.getHttpServer() as unknown as Server;
    const { port } = server.address() as AddressInfo;
    url = `ws://127.0.0.1:${port}/ws`;
    await resetDatabase(app);
  });

  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.terminate();
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });

  /** Connects like the iOS app: Bearer token in the handshake headers. */
  async function connect(token?: string) {
    const socket = new WebSocket(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    sockets.push(socket);
    const received: Received[] = [];
    socket.on('message', (raw: Buffer) =>
      received.push(JSON.parse(raw.toString('utf8')) as Received),
    );
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', reject);
    });
    // Authentication finishes just after "open": give it a moment before acting.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const next = async (event: string) => {
      for (let i = 0; i < 100; i++) {
        const found = received.find((m) => m.event === event);
        if (found) return found.data;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error(`No ${event} event`);
    };
    return { socket, received, next };
  }

  async function matchedPair() {
    const ada = await onboardedUser(app, {
      email: 'ada@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
    const bo = await onboardedUser(app, {
      email: 'bo@example.com',
      displayName: 'Bo',
      gender: 'man',
      interestedIn: ['woman'],
    });
    return { ada, bo };
  }

  it('the person who liked first hears about the match live', async () => {
    const { ada, bo } = await matchedPair();
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const boLive = await connect(bo.token);
    const res = await http()
      .post(`/discover/${bo.id}/like`)
      .set(as(ada))
      .expect(200);
    expect(await boLive.next('match.new')).toEqual({
      matchId: res.body.matchId,
      source: 'discover',
    });
  });

  it('a message reaches the other person at once, with their unread count', async () => {
    const { ada, bo } = await matchedPair();
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const { body } = await http()
      .post(`/discover/${bo.id}/like`)
      .set(as(ada))
      .expect(200);
    const boLive = await connect(bo.token);

    await http()
      .post(`/conversations/${body.matchId}/messages`)
      .set(as(ada))
      .send({ clientMessageId: randomUUID(), text: 'Hello Bo' })
      .expect(201);

    expect(await boLive.next('message.new')).toEqual({
      matchId: body.matchId,
      message: expect.objectContaining({
        text: 'Hello Bo',
        fromMe: false,
        clientMessageId: null,
      }),
    });
    expect(await boLive.next('unread.changed')).toEqual({ totalUnread: 1 });
  });

  it('a retried message is not announced twice', async () => {
    const { ada, bo } = await matchedPair();
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const { body } = await http()
      .post(`/discover/${bo.id}/like`)
      .set(as(ada))
      .expect(200);
    const boLive = await connect(bo.token);
    const clientMessageId = randomUUID();
    for (let i = 0; i < 2; i++) {
      await http()
        .post(`/conversations/${body.matchId}/messages`)
        .set(as(ada))
        .send({ clientMessageId, text: 'Once' })
        .expect(201);
    }
    await boLive.next('message.new');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(
      boLive.received.filter((m) => m.event === 'message.new'),
    ).toHaveLength(1);
  });

  it('unmatch removes the chat live on the other phone', async () => {
    const { ada, bo } = await matchedPair();
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const { body } = await http()
      .post(`/discover/${bo.id}/like`)
      .set(as(ada))
      .expect(200);
    const adaLive = await connect(ada.token);
    await http().delete(`/matches/${body.matchId}`).set(as(bo)).expect(204);
    expect(await adaLive.next('match.removed')).toEqual({
      matchId: body.matchId,
    });
  });

  it('a block removes the chat live on both phones, like an unmatch', async () => {
    const { ada, bo, matchId } = await matched();
    const adaLive = await connect(ada.token);
    const boLive = await connect(bo.token);
    await http().post(`/people/${ada.id}/block`).set(as(bo)).expect(204);
    expect(await adaLive.next('match.removed')).toEqual({ matchId });
    expect(await boLive.next('match.removed')).toEqual({ matchId });
  });

  it('a like shows up live as a notification, with the badge count', async () => {
    const { ada, bo } = await matchedPair();
    const adaLive = await connect(ada.token);
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    expect(await adaLive.next('notification.new')).toEqual({
      notification: expect.objectContaining({
        type: 'like_received',
        read: false,
      }),
      unreadCount: 1,
    });
  });

  async function matched() {
    const { ada, bo } = await matchedPair();
    await http().post(`/discover/${ada.id}/like`).set(as(bo)).expect(200);
    const { body } = await http()
      .post(`/discover/${bo.id}/like`)
      .set(as(ada))
      .expect(200);
    return { ada, bo, matchId: body.matchId as string };
  }

  it('typing is relayed to the other person and expires on its own', async () => {
    const { ada, bo, matchId } = await matched();
    const adaLive = await connect(ada.token);
    const boLive = await connect(bo.token);
    adaLive.socket.send(
      JSON.stringify({ event: 'typing', data: { matchId, isTyping: true } }),
    );
    expect(await boLive.next('typing')).toEqual({ matchId, isTyping: true });
    // No update for 5 s: the server switches it off.
    await new Promise((resolve) => setTimeout(resolve, 5_300));
    const offs = boLive.received.filter(
      (m) => m.event === 'typing' && m.data.isTyping === false,
    );
    expect(offs).toHaveLength(1);
  }, 10_000);

  it('sending a message ends typing at once', async () => {
    const { ada, bo, matchId } = await matched();
    const adaLive = await connect(ada.token);
    const boLive = await connect(bo.token);
    adaLive.socket.send(
      JSON.stringify({ event: 'typing', data: { matchId, isTyping: true } }),
    );
    await boLive.next('typing');
    await http()
      .post(`/conversations/${matchId}/messages`)
      .set(as(ada))
      .send({ clientMessageId: randomUUID(), text: 'Done typing' })
      .expect(201);
    await boLive.next('message.new');
    expect(
      boLive.received
        .filter((m) => m.event === 'typing')
        .map((m) => m.data.isTyping),
    ).toEqual([true, false]);
  });

  it('a tapback reaches both people live', async () => {
    const { ada, bo, matchId } = await matched();
    const msg = (
      await http()
        .post(`/conversations/${matchId}/messages`)
        .set(as(ada))
        .send({ clientMessageId: randomUUID(), text: 'Hi' })
        .expect(201)
    ).body.message;
    const adaLive = await connect(ada.token);
    await http()
      .post(`/conversations/${matchId}/messages/${msg.id}/reaction`)
      .set(as(bo))
      .send({ reaction: 'heart' })
      .expect(200);
    expect(await adaLive.next('message.reaction')).toEqual({
      matchId,
      messageId: msg.id,
      reactions: [{ reaction: 'heart', fromMe: false }],
    });
  });

  it('typing from someone not in the chat is ignored', async () => {
    const { bo, matchId } = await matched();
    const eve = await onboardedUser(app, {
      email: 'eve@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
    const eveLive = await connect(eve.token);
    const boLive = await connect(bo.token);
    eveLive.socket.send(
      JSON.stringify({ event: 'typing', data: { matchId, isTyping: true } }),
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(boLive.received.filter((m) => m.event === 'typing')).toEqual([]);
  });

  it('a socket without a valid token is closed and gets nothing', async () => {
    const socket = new WebSocket(url, {
      headers: { Authorization: 'Bearer not-a-token' },
    });
    sockets.push(socket);
    const closed = new Promise<number>((resolve) =>
      socket.once('close', (code) => resolve(code)),
    );
    expect(await closed).toBeGreaterThanOrEqual(1000);
  });
});
