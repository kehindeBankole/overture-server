import { reasonsFor, type ReasonFacts } from './reasons.js';

const blank: ReasonFacts = {
  relationshipGoal: null,
  interests: [],
  languages: [],
  hometown: null,
  familyPlans: null,
};

describe('reasonsFor', () => {
  it('finds shared facts, in order, at most 3', () => {
    const me: ReasonFacts = {
      relationshipGoal: 'long_term',
      interests: ['afrobeats', 'cooking', 'travel'],
      languages: ['english', 'yoruba'],
      hometown: 'Ibadan',
      familyPlans: 'want',
    };
    const them: ReasonFacts = {
      relationshipGoal: 'long_term_open', // same phrase as long_term
      interests: ['travel', 'cooking'],
      languages: ['english', 'yoruba'],
      hometown: ' ibadan ',
      familyPlans: 'want',
    };
    expect(reasonsFor(me, them, 'discovery')).toEqual([
      'You both want something long-term',
      'You both want children',
      'You both like travel and cooking',
    ]);
  });

  it('ignores English, and matches hometown regardless of case', () => {
    expect(
      reasonsFor(
        { ...blank, languages: ['english'], hometown: 'Enugu' },
        { ...blank, languages: ['english'], hometown: 'ENUGU' },
        'agent',
      ),
    ).toEqual(["You're both from ENUGU"]);
  });

  it('says nothing about facts only one person shared', () => {
    expect(
      reasonsFor(
        { ...blank, relationshipGoal: 'long_term' },
        blank,
        'discovery',
      ),
    ).toEqual([]);
  });

  it('gives no reasons in Manual mode', () => {
    const same: ReasonFacts = { ...blank, interests: ['football'] };
    expect(reasonsFor(same, same, 'manual')).toEqual([]);
    expect(reasonsFor(same, same, 'discovery')).toEqual([
      'You both like football',
    ]);
  });
});
