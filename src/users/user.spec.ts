import { ageOn, isComplete, type Profile } from './user.js';

// Service-level rules (date of birth lock, 18+) are covered in
// test/me-profile.e2e-spec.ts.

describe('ageOn', () => {
  const today = new Date('2026-11-26T12:00:00Z');

  it('counts a birthday that is today', () => {
    expect(ageOn('2008-11-26', today)).toBe(18);
  });

  it("doesn't count a birthday that is tomorrow", () => {
    expect(ageOn('2008-11-27', today)).toBe(17);
  });

  it('handles 29 February', () => {
    expect(ageOn('2004-02-29', new Date('2026-02-28T12:00:00Z'))).toBe(21);
    expect(ageOn('2004-02-29', new Date('2026-03-01T12:00:00Z'))).toBe(22);
  });
});

describe('isComplete', () => {
  const complete: Profile = {
    userId: 'u1',
    status: 'draft',
    displayName: 'Ada',
    dateOfBirth: '1995-06-15',
    country: 'NG',
    gender: 'woman',
    showGenderOnProfile: true,
    interestedIn: ['man'],
    bio: null,
  };

  it('needs name, date of birth, country, gender and at least one interest', () => {
    expect(isComplete(complete)).toBe(true);
  });

  it.each([
    ['displayName', null],
    ['dateOfBirth', null],
    ['country', null],
    ['gender', null],
    ['interestedIn', []],
  ] as const)('is not complete without %s', (field, empty) => {
    expect(isComplete({ ...complete, [field]: empty })).toBe(false);
  });

  it("doesn't need a bio", () => {
    expect(isComplete({ ...complete, bio: null })).toBe(true);
  });
});
