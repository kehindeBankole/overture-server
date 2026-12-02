import type { ProfileDetails } from '../users/profile-details.js';
import { cleanRanking, describeForRanking } from './ranker.js';

const empty: ProfileDetails = {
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
};

describe('describeForRanking', () => {
  const today = new Date('2026-12-02');

  it('sends labels, not stored keys, and leaves out religion', () => {
    const profile = describeForRanking(
      'p1',
      {
        ...empty,
        dateOfBirth: '1995-06-15',
        bio: 'Engineer in Yaba',
        relationshipGoal: 'long_term',
        familyPlans: 'want',
        religion: 'christian',
        interests: ['live_music'],
        prompts: [{ promptId: 'green_flag', answer: 'Kindness to waiters' }],
      },
      today,
    );
    expect(profile).toEqual({
      ref: 'p1',
      age: 31,
      bio: 'Engineer in Yaba',
      relationshipGoal: 'Long-term relationship',
      familyPlans: 'Want children',
      interests: ['Live music'],
      prompts: [
        { question: 'A green flag I look for…', answer: 'Kindness to waiters' },
      ],
    });
  });

  it('leaves out every field that was not answered', () => {
    expect(
      describeForRanking(
        'p2',
        { ...empty, dateOfBirth: '2000-01-01', bio: null },
        today,
      ),
    ).toEqual({ ref: 'p2', age: 26 });
  });
});

describe('cleanRanking', () => {
  const limits = { maxReasons: 2, maxLength: 20 };

  it('drops unknown and repeated people and keeps the order', () => {
    const refs = new Set(['p1', 'p2']);
    expect(
      cleanRanking(
        [
          { ref: 'p2', reasons: [] },
          { ref: 'viewer', reasons: [] },
          { ref: 'p9', reasons: [] },
          { ref: 'p2', reasons: ['again'] },
          { ref: 'p1', reasons: [] },
        ],
        refs,
        limits,
      ).map((r) => r.ref),
    ).toEqual(['p2', 'p1']);
  });

  it('trims reasons, drops empty or long ones and caps the count', () => {
    const [ranked] = cleanRanking(
      [{ ref: 'p1', reasons: ['  a  ', '', 'x'.repeat(21), 'b', 'c'] }],
      new Set(['p1']),
      limits,
    );
    expect(ranked.reasons).toEqual(['a', 'b']);
  });
});
