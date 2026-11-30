import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

const details = {
  relationshipGoal: 'long_term',
  heightCm: 178,
  jobTitle: 'Product designer',
  education: 'University of Lagos',
  hometown: 'Ibadan',
  area: 'Yaba, Lagos',
  languages: ['english', 'yoruba'],
  religion: 'christian',
  drinking: 'sometimes',
  smoking: 'never',
  hasChildren: 'no',
  familyPlans: 'want',
  interests: ['afrobeats', 'cooking', 'travel'],
  prompts: [
    { promptId: 'perfect_sunday', answer: 'Church, then suya at Ikoyi.' },
    { promptId: 'best_jollof', answer: 'Nigerian. Next question.' },
  ],
};

describe('profile details (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const ada = () =>
    onboardedUser(app, {
      email: 'ada@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
  const bo = (extra = {}) =>
    onboardedUser(app, {
      email: 'bo@example.com',
      displayName: 'Bo',
      gender: 'man',
      interestedIn: ['woman'],
      ...extra,
    });

  it('PATCH /me saves every detail and GET /me returns them', async () => {
    const { token } = await ada();
    await http().patch('/me').set(as(token)).send(details).expect(200);
    const { body } = await http().get('/me').set(as(token)).expect(200);
    expect(body.profile).toMatchObject(details);
  });

  it('null or an empty string clears a detail', async () => {
    const { token } = await ada();
    await http().patch('/me').set(as(token)).send(details).expect(200);
    const { body } = await http()
      .patch('/me')
      .set(as(token))
      .send({ jobTitle: '', religion: null, interests: [] })
      .expect(200);
    expect(body.profile).toMatchObject({
      jobTitle: null,
      religion: null,
      interests: [],
      hometown: 'Ibadan', // untouched
    });
  });

  it('rejects values not in the lists, with user-facing messages', async () => {
    const { token } = await ada();
    const res = await http()
      .patch('/me')
      .set(as(token))
      .send({
        drinking: 'daily',
        heightCm: 20,
        interests: ['afrobeats', 'afrobeats'],
        prompts: [{ promptId: 'made_up', answer: 'x' }],
      })
      .expect(400);
    expect(res.body.fields).toEqual(
      expect.arrayContaining([
        { path: 'drinking', message: 'Choose one of the options.' },
        { path: 'heightCm', message: 'Enter a real height.' },
        { path: 'interests', message: 'Each option can only be chosen once.' },
        {
          path: 'prompts.0.promptId',
          message: 'Choose a prompt from the list.',
        },
      ]),
    );
  });

  it('allows at most 3 prompts and 10 interests', async () => {
    const { token } = await ada();
    const res = await http()
      .patch('/me')
      .set(as(token))
      .send({
        prompts: ['green_flag', 'first_date', 'learning', 'love_language'].map(
          (promptId) => ({ promptId, answer: 'Yes' }),
        ),
      })
      .expect(400);
    expect(res.body.fields).toEqual([
      { path: 'prompts', message: 'Answer up to 3 prompts.' },
    ]);
  });

  it('Discover shows the details and why you are seeing them', async () => {
    const me = await ada();
    await http()
      .patch('/me')
      .set(as(me.token))
      .send({
        relationshipGoal: 'long_term',
        interests: ['cooking'],
        languages: ['english', 'yoruba'],
      })
      .expect(200);
    await bo({ profile: details });

    const [card] = (await http().get('/discover').set(as(me.token))).body.cards;
    expect(card).toMatchObject({ displayName: 'Bo', ...details });
    // Ada is in Discovery mode (the helper's default).
    expect(card.reasons).toEqual([
      'You both want something long-term',
      'You both like cooking',
      'You both speak Yoruba',
    ]);
  });

  it('GET /people/:id opens a profile you can see, 404 otherwise', async () => {
    const me = await ada();
    const him = await bo({ profile: details });
    const { body } = await http()
      .get(`/people/${him.id}`)
      .set(as(me.token))
      .expect(200);
    expect(body).toMatchObject({
      userId: him.id,
      jobTitle: 'Product designer',
    });
    expect(body.photos).toHaveLength(1);

    const kofi = await onboardedUser(app, {
      email: 'kofi@example.com',
      gender: 'man',
      interestedIn: ['woman'],
      country: 'GH',
    });
    await http().get(`/people/${kofi.id}`).set(as(me.token)).expect(404);
  });

  it('a match stays viewable after they move country', async () => {
    const me = await ada();
    const him = await bo();
    for (const [from, to] of [
      [me, him],
      [him, me],
    ]) {
      await http()
        .post(`/discover/${to.id}/like`)
        .set(as(from.token))
        .expect(200);
    }
    await http()
      .patch('/me')
      .set(as(him.token))
      .send({ country: 'GH' })
      .expect(200);
    await http().get(`/people/${him.id}`).set(as(me.token)).expect(200);
  });

  it('GET /profile-options lists keys and labels for the pickers', async () => {
    const { token } = await ada();
    const { body } = await http()
      .get('/profile-options')
      .set(as(token))
      .expect(200);
    expect(body.drinking).toEqual([
      { key: 'never', label: 'Never' },
      { key: 'sometimes', label: 'Sometimes' },
      { key: 'often', label: 'Often' },
    ]);
    expect(body.prompts).toContainEqual({
      key: 'best_jollof',
      label: 'Settle this: the best jollof is…',
    });
    expect(body.limits).toMatchObject({ promptsMax: 3, interestsMax: 10 });
  });
});
