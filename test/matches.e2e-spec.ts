import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

describe('GET /matches (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const like = (token: string, userId: string) =>
    http()
      .post(`/discover/${userId}/like`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  const matchesOf = async (token: string) =>
    (
      await http()
        .get('/matches')
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body.matches as {
      matchId: string;
      person: { displayName: string };
    }[];

  const person = (
    displayName: string,
    gender: string,
    interestedIn: string[],
  ) =>
    onboardedUser(app, {
      email: `${displayName.toLowerCase()}@example.com`,
      displayName,
      gender,
      interestedIn,
    });

  it('is empty before any match', async () => {
    const ada = await person('Ada', 'woman', ['man']);
    expect(await matchesOf(ada.token)).toEqual([]);
  });

  it('shows the match to BOTH people, each seeing the other person', async () => {
    const ada = await person('Ada', 'woman', ['man']);
    const bo = await person('Bo', 'man', ['woman']);
    await like(bo.token, ada.id);
    const { body } = await like(ada.token, bo.id);

    const [adaSees] = await matchesOf(ada.token);
    expect(adaSees).toEqual({
      matchId: body.matchId,
      source: 'discover',
      matchedAt: expect.any(String),
      person: {
        userId: bo.id,
        displayName: 'Bo',
        age: expect.any(Number),
        gender: 'man',
        bio: null,
        photoUrl: expect.stringContaining('/files?'),
      },
    });
    const [boSees] = await matchesOf(bo.token);
    expect(boSees.matchId).toBe(body.matchId);
    expect(boSees.person.displayName).toBe('Ada');
    expect(JSON.stringify(boSees)).not.toMatch(/@example|1995/);
  });

  it('a one-way like is not in matches', async () => {
    const ada = await person('Ada', 'woman', ['man']);
    const bo = await person('Bo', 'man', ['woman']);
    await like(ada.token, bo.id);
    expect(await matchesOf(ada.token)).toEqual([]);
    expect(await matchesOf(bo.token)).toEqual([]);
  });

  it('lists newest matches first', async () => {
    const ada = await person('Ada', 'woman', ['man']);
    for (const name of ['Bo', 'Chidi']) {
      const guy = await person(name, 'man', ['woman']);
      await like(guy.token, ada.id);
      await like(ada.token, guy.id);
    }
    const names = (await matchesOf(ada.token)).map((m) => m.person.displayName);
    expect(names).toEqual(['Chidi', 'Bo']);
  });

  it('needs a signed-in user', async () => {
    await http().get('/matches').expect(401);
  });
});
