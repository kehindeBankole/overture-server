import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import type {
  AgentBrain,
  TurnInput,
  TurnOutput,
  VerdictInput,
  VerdictOutput,
} from '../src/agents/agent-brain.js';
import { AgentWorker } from '../src/agents/agent-worker.js';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

type Person = { id: string; token: string };

class FakeBrain implements AgentBrain {
  readonly enabled = true;
  readonly model = 'fake-model';
  turns: TurnInput[] = [];
  verdicts: VerdictInput[] = [];
  verdictFor: (input: VerdictInput) => VerdictOutput['verdict'] = () => 'intro';

  turn(input: TurnInput): Promise<TurnOutput> {
    this.turns.push(input);
    return Promise.resolve({
      message: `${input.person.firstName} message ${input.transcript.length + 1}`,
      notes: {
        summary: 'Talking about weekends',
        whyItCouldWork: ['You both want something long-term'],
        stillChecking: ['Family plans'],
      },
    });
  }

  verdict(input: VerdictInput): Promise<VerdictOutput> {
    this.verdicts.push(input);
    return Promise.resolve({
      verdict: this.verdictFor(input),
      summary: 'Values and weekend plans look aligned.',
      whyItCouldWork: ['You both love live music'],
      stillChecking: [],
    });
  }
}

describe('Agent conversations (e2e)', () => {
  let app: INestApplication<App>;
  let brain: FakeBrain;
  let ada: Person;
  let bo: Person;
  let chidi: Person;

  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });
  const worker = () => app.get(AgentWorker);
  const sql = <T>(query: string, params: unknown[] = []) =>
    app.get(DataSource).query<T>(query, params);

  const agentMode = (p: Person, sharedTopics: string[] = []) =>
    http()
      .patch('/me/dating-settings')
      .set(as(p))
      .send({
        mode: 'agent',
        agentOptIn: true,
        agentConsentVersion: '2026-11-27',
        sharedTopics,
      })
      .expect(200);
  const status = async (p: Person) =>
    (await http().get('/agent').set(as(p)).expect(200)).body;
  const list = async (p: Person, query = '') =>
    (await http().get(`/agent/conversations${query}`).set(as(p)).expect(200))
      .body as {
      id: string;
      status: string;
      goAheadAt: string | null;
      intro: { state: string } | null;
      person: { userId: string };
    }[];
  const detail = async (p: Person, id: string) =>
    (await http().get(`/agent/conversations/${id}`).set(as(p)).expect(200))
      .body;
  const act = (p: Person, id: string, action: string) =>
    http().post(`/agent/conversations/${id}/${action}`).set(as(p));
  // The conversation between two people, from the first person's side.
  const between = async (p: Person, other: Person) =>
    (await list(p)).find((c) => c.person.userId === other.id)!;
  const startBoth = async (id: string) => {
    await act(ada, id, 'start').expect(200);
    await act(bo, id, 'start').expect(200);
  };

  beforeEach(async () => {
    brain = new FakeBrain();
    app = await createTestApp({ brain });
    await resetDatabase(app);
    const man = (email: string, displayName: string) =>
      onboardedUser(app, {
        email,
        displayName,
        gender: 'man',
        interestedIn: ['woman'],
        profile: { jobTitle: 'Architect', religion: 'christian' },
      });
    ada = await onboardedUser(app, {
      email: 'ada@example.com',
      gender: 'woman',
      interestedIn: ['man'],
      profile: { jobTitle: 'Product designer' },
    });
    bo = await man('bo@example.com', 'Bo');
    chidi = await man('chidi@example.com', 'Chidi');
    await agentMode(ada);
    await agentMode(bo, ['job']);
  });

  afterEach(async () => {
    await app.close();
  });

  it('is off outside Agent mode, and can be paused and resumed in it', async () => {
    expect((await status(chidi)).status).toBe('off');
    await http()
      .patch('/agent')
      .set(as(chidi))
      .send({ status: 'paused' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('AGENT_MODE_OFF'));

    expect(await status(ada)).toMatchObject({
      status: 'active',
      activeConversations: 0,
      awaitingYou: 0,
      suggestedIntros: 0,
      knows: { boundaries: 0, aboutYou: { lookingFor: false } },
    });
    const paused = await http()
      .patch('/agent')
      .set(as(ada))
      .send({ status: 'paused' })
      .expect(200);
    expect(paused.body.status).toBe('paused');
  });

  it('proposes only people whose agent is on, once, and tells both', async () => {
    await worker().proposeFor(ada.id);
    await worker().proposeFor(ada.id);

    const mine = await list(ada);
    expect(mine.map((c) => c.person.userId)).toEqual([bo.id]); // not Chidi
    expect(mine[0].status).toBe('awaiting_you');
    const theirs = await list(bo);
    expect(theirs).toHaveLength(1);
    expect((await status(bo)).awaitingYou).toBe(1);

    const inbox = await http().get('/notifications').set(as(bo)).expect(200);
    expect(inbox.body.notifications[0]).toMatchObject({
      type: 'agent_proposed',
      conversationId: theirs[0].id,
      person: { userId: ada.id },
    });
  });

  it('starts only after both say Go ahead, then talks, judges and suggests an intro', async () => {
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);

    const mine = await act(ada, id, 'start').expect(200);
    expect(mine.body.status).toBe('awaiting_them');
    expect((await between(ada, bo)).goAheadAt).toEqual(expect.any(String));
    expect((await between(bo, ada)).goAheadAt).toBeNull();
    expect((await between(bo, ada)).status).toBe('awaiting_you');
    await worker().runDue();
    expect(brain.turns).toHaveLength(0);

    await act(bo, id, 'start').expect(200);
    expect((await detail(ada, id)).status).toBe('in_progress');
    await worker().runDue();

    const messages = (
      await http()
        .get(`/agent/conversations/${id}/messages`)
        .set(as(ada))
        .expect(200)
    ).body as { from: string; text: string }[];
    expect(messages).toHaveLength(12);
    const adaAgent = messages.filter((m) => m.from === 'your_agent');
    expect(adaAgent).toHaveLength(6);
    expect(adaAgent.every((m) => m.text.startsWith('Ada'))).toBe(true);

    const seen = await detail(ada, id);
    expect(seen).toMatchObject({
      status: 'intro_suggested',
      messageCount: 12,
      summary: 'Values and weekend plans look aligned.',
      whyItCouldWork: ['You both love live music'],
      shared: [
        'Your first name and age',
        'Your interests and languages',
        'Your drinking and smoking habits',
      ].filter((label) => seen.shared.includes(label)),
      intro: { state: 'suggested', requestedAt: null },
    });
    expect(seen.shared[0]).toBe('Your first name and age');
    expect((await status(bo)).suggestedIntros).toBe(1);
  });

  it('only shares the topics a person allowed, and keeps "looking for" out of the talk', async () => {
    await http()
      .patch('/me/dating-settings')
      .set(as(ada))
      .send({ lookingFor: 'Someone who loves jazz' })
      .expect(200);
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await startBoth(id);
    await worker().runDue();

    const adaTurn = brain.turns.find((t) => t.person.firstName === 'Ada')!;
    const boTurn = brain.turns.find((t) => t.person.firstName === 'Bo')!;
    expect(adaTurn.person.job).toBeUndefined(); // Ada shared no topics
    expect(boTurn.person.job).toBe('Architect'); // Bo shared his job
    expect(boTurn.person.religion).toBeUndefined(); // but not his faith
    const talk = JSON.stringify(brain.turns);
    for (const leak of [ada.id, bo.id, 'ada@example.com', 'jazz']) {
      expect(talk).not.toContain(leak);
    }
    const adaVerdict = brain.verdicts.find((v) => v.person.firstName === 'Ada');
    expect(adaVerdict?.person.lookingFor).toBe('Someone who loves jazz');

    expect((await detail(bo, id)).shared).toContain('Your job and education');
    expect((await detail(ada, id)).shared).not.toContain(
      'Your job and education',
    );
  });

  it('matches once both people ask for the intro', async () => {
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await startBoth(id);
    await worker().runDue();

    const first = await act(ada, id, 'intro').expect(200);
    expect(first.body).toEqual({ matched: false });
    expect((await between(ada, bo)).intro?.state).toBe('waiting_for_them');
    expect((await detail(ada, id)).intro.state).toBe('waiting_for_them');
    expect((await detail(bo, id)).intro.state).toBe('suggested');

    const second = await act(bo, id, 'intro').expect(200);
    expect(second.body.matched).toBe(true);
    expect((await detail(ada, id)).intro).toMatchObject({
      state: 'matched',
      matchId: second.body.matchId,
    });
    const chats = await http().get('/conversations').set(as(ada)).expect(200);
    expect(chats.body.newMatches[0]).toMatchObject({
      matchId: second.body.matchId,
      source: 'agent_intro',
    });
  });

  it('ends quietly when the agents find no fit', async () => {
    brain.verdictFor = (input) =>
      input.person.firstName === 'Bo' ? 'no_fit' : 'intro';
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await startBoth(id);
    await worker().runDue();

    expect(await detail(ada, id)).toMatchObject({
      status: 'ended',
      endedReason: 'no_fit',
      intro: null,
    });
  });

  it('a skip is never shown to the other person; their proposal just expires', async () => {
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await act(ada, id, 'skip').expect(204);

    expect((await detail(ada, id)).endedReason).toBe('skipped');
    await act(bo, id, 'start').expect(200);
    expect((await detail(bo, id)).status).toBe('awaiting_them');

    await sql(
      `UPDATE agent_conversations SET proposed_at = now() - interval '4 days'`,
    );
    await worker().expireDue();
    expect(await detail(bo, id)).toMatchObject({
      status: 'ended',
      endedReason: 'expired',
    });
  });

  it('take over ends it for both and hands back the profile', async () => {
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await startBoth(id);

    const res = await act(ada, id, 'take-over').expect(200);
    expect(res.body.card.userId).toBe(bo.id);
    expect((await detail(ada, id)).endedReason).toBe('taken_over');
    expect((await detail(bo, id)).endedReason).toBe('closed');

    await act(ada, id, 'stop')
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('CONVERSATION_ENDED'));
    await worker().runDue();
    expect(brain.turns).toHaveLength(0);
  });

  it('"Ask for intro now" stops the talk and suggests the intro to the other person', async () => {
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await startBoth(id);

    await act(ada, id, 'intro').expect(200);
    expect((await detail(ada, id)).intro.state).toBe('waiting_for_them');
    expect((await detail(bo, id)).intro.state).toBe('suggested');
    await worker().runDue();
    expect(brain.turns).toHaveLength(0);

    await act(bo, id, 'intro/dismiss').expect(204);
    expect((await detail(bo, id)).endedReason).toBe('dismissed');
    expect((await detail(ada, id)).intro.state).toBe('waiting_for_them');
  });

  it('caps the conversations a person has committed to at 3', async () => {
    const more = await Promise.all(
      ['dayo', 'emeka', 'femi'].map((name) =>
        onboardedUser(app, {
          email: `${name}@example.com`,
          displayName: name,
          gender: 'man',
          interestedIn: ['woman'],
        }),
      ),
    );
    for (const p of more) await agentMode(p);
    await worker().proposeFor(ada.id);
    const ids = (await list(ada)).map((c) => c.id);
    expect(ids).toHaveLength(4);

    for (const id of ids.slice(0, 3)) await act(ada, id, 'start').expect(200);
    await act(ada, ids[3], 'start')
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('AGENT_LIMIT_REACHED'));
    expect((await status(ada)).activeConversations).toBe(3);
  });

  it('pausing holds the talk, and leaving Agent mode ends it', async () => {
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await startBoth(id);
    await http().patch('/agent').set(as(ada)).send({ status: 'paused' });
    await worker().runDue();
    expect(brain.turns).toHaveLength(0);

    await http()
      .patch('/me/dating-settings')
      .set(as(ada))
      .send({ mode: 'discovery' })
      .expect(200);
    expect((await detail(ada, id)).endedReason).toBe('mode_changed');
    expect((await detail(bo, id)).endedReason).toBe('closed');
  });

  it('a block hides the conversation from both, and strangers get a 404', async () => {
    await worker().proposeFor(ada.id);
    const { id } = await between(ada, bo);
    await http().get(`/agent/conversations/${id}`).set(as(chidi)).expect(404);

    await http().post(`/people/${ada.id}/block`).set(as(bo)).expect(204);
    expect(await list(ada)).toEqual([]);
    expect(await list(bo)).toEqual([]);
    await act(ada, id, 'start').expect(404);
  });
});
