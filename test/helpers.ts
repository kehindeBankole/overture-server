import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import sharp from 'sharp';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { AGENT_BRAIN, type AgentBrain } from '../src/agents/agent-brain.js';
import { RANKER, type Ranker } from '../src/recommendations/ranker.js';

/** Boots the real app against the test database (see vitest.config.e2e.ts). */
// Tests never call a real model, even when .env has a key.
const noRanker: Ranker = {
  enabled: false,
  model: null,
  rank: () => Promise.reject(new Error('No ranker in this test')),
};

const noBrain: AgentBrain = {
  enabled: false,
  model: null,
  turn: () => Promise.reject(new Error('No agent in this test')),
  verdict: () => Promise.reject(new Error('No agent in this test')),
};

export async function createTestApp(
  options: { ranker?: Ranker; brain?: AgentBrain } = {},
): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    // The real hash costs ~0.3 s and 128 MiB on purpose; tests use a cheap one.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .overrideProvider(RANKER)
    .useValue(options.ranker ?? noRanker)
    .overrideProvider(AGENT_BRAIN)
    .useValue(options.brain ?? noBrain)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

/** Empties every table. CASCADE follows the foreign keys from users. */
export async function resetDatabase(app: INestApplication<App>): Promise<void> {
  await app
    .get(DataSource)
    .query(
      'TRUNCATE users, dating_settings, refresh_tokens, refresh_token_revoked_families CASCADE',
    );
}

/** A valid sign-up body (18+, real country, current rules). Override fields per test. */
export function registration(overrides: Record<string, unknown> = {}) {
  return {
    email: 'ada@example.com',
    password: 'correct horse',
    displayName: 'Ada',
    dateOfBirth: '1995-06-15',
    country: 'NG',
    rulesVersion: '2026-11-27',
    ...overrides,
  };
}

/** Registers a user through the real endpoint and returns its access token. */
export async function registerUser(
  app: INestApplication<App>,
  email = 'ada@example.com',
  password = 'correct horse',
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/auth/register')
    .send(registration({ email, password }))
    .expect(201);
  return res.body.session.accessToken as string;
}

/** A user who finished setup: profile, a photo and a dating mode. */
export async function onboardedUser(
  app: INestApplication<App>,
  person: {
    email: string;
    gender: string;
    interestedIn: string[];
    country?: string;
    displayName?: string;
    dateOfBirth?: string;
    profile?: Record<string, unknown>;
  },
): Promise<{ id: string; token: string }> {
  const http = request(app.getHttpServer());
  const res = await http
    .post('/auth/register')
    .send(
      registration({
        email: person.email,
        country: person.country ?? 'NG',
        displayName: person.displayName ?? 'Ada',
        dateOfBirth: person.dateOfBirth ?? '1995-06-15',
      }),
    )
    .expect(201);
  const token = res.body.session.accessToken as string;
  const auth = `Bearer ${token}`;
  const me = await request(app.getHttpServer())
    .patch('/me')
    .set('Authorization', auth)
    .send({
      gender: person.gender,
      interestedIn: person.interestedIn,
      ...person.profile,
    })
    .expect(200);
  await uploadPhoto(app, token);
  await request(app.getHttpServer())
    .patch('/me/dating-settings')
    .set('Authorization', auth)
    .send({ mode: 'discovery' })
    .expect(200);
  return { id: me.body.user.id as string, token };
}

// A 2000x1500 JPEG with EXIF data, like a photo straight off a phone. Tests check
// that the EXIF is stripped and the image resized.
export function testPhoto(
  options: { width?: number; height?: number } = {},
): Promise<Buffer> {
  return sharp({
    create: {
      width: options.width ?? 2000,
      height: options.height ?? 1500,
      channels: 3,
      background: { r: 200, g: 120, b: 80 },
    },
  })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestPhone', Copyright: 'EXIF-MARKER-123' } })
    .toBuffer();
}

/** Uploads a photo through the real endpoint. Returns the response (photos list). */
export async function uploadPhoto(
  app: INestApplication<App>,
  token: string,
  photo?: Buffer,
) {
  return request(app.getHttpServer())
    .post('/me/photos')
    .set('Authorization', `Bearer ${token}`)
    .attach('photo', photo ?? (await testPhoto()), 'photo.jpg')
    .expect(201);
}

// Emails go over SMTP to Mailpit (compose.yaml); tests read them back through its
// HTTP API: https://mailpit.axllent.org/docs/api-v1/
const MAILPIT = 'http://localhost:8025/api/v1';
const toQuery = (to: string) => `query=${encodeURIComponent(`to:"${to}"`)}`;

/** Deletes every email sent to `to`, so one test can't read another's mail. */
export async function clearMail(to: string): Promise<void> {
  await fetch(`${MAILPIT}/search?${toQuery(to)}`, { method: 'DELETE' });
}

export async function countMail(to: string): Promise<number> {
  const res = await fetch(`${MAILPIT}/search?${toQuery(to)}`);
  return ((await res.json()) as { messages_count: number }).messages_count;
}

// Polls for the newest email to `to`: reset codes are sent in the background.
export async function waitForMail(
  to: string,
): Promise<{ subject: string; text: string }> {
  for (let i = 0; i < 200; i++) {
    const res = await fetch(`${MAILPIT}/search?${toQuery(to)}`);
    const { messages } = (await res.json()) as { messages: { ID: string }[] };
    if (messages.length) {
      const mail = await fetch(`${MAILPIT}/message/${messages[0].ID}`);
      const { Subject, Text } = (await mail.json()) as {
        Subject: string;
        Text: string;
      };
      return { subject: Subject, text: Text };
    }
    await new Promise((resolve) => setTimeout(resolve, 50)); // up to 10 s in total
  }
  throw new Error(`No email sent to ${to}`);
}
