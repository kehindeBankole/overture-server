import { onboardingStep } from './onboarding-step.js';
import type { Profile } from './user.js';

describe('onboardingStep', () => {
  const justSignedUp = { gender: null, interestedIn: [] };

  const answered: Pick<Profile, 'gender' | 'interestedIn'> = {
    gender: 'woman',
    interestedIn: ['man'],
  };

  it('goes gender → interested in → photo → dating mode → done, in that order', () => {
    expect(onboardingStep(justSignedUp, { mode: null }, 0)).toBe('gender');
    expect(
      onboardingStep({ gender: 'woman', interestedIn: [] }, { mode: null }, 0),
    ).toBe('interested_in');
    expect(onboardingStep(answered, { mode: null }, 0)).toBe('photo');
    expect(onboardingStep(answered, { mode: null }, 1)).toBe('dating_mode');
    expect(onboardingStep(answered, { mode: 'discovery' }, 1)).toBe('done');
  });

  it('sends an account with no photo back to the photo step, even with a mode', () => {
    expect(onboardingStep(answered, { mode: 'discovery' }, 0)).toBe('photo');
  });

  it('is done in Agent mode too (consent is saved together with the mode)', () => {
    expect(
      onboardingStep(
        { gender: 'man', interestedIn: ['woman'] },
        { mode: 'agent' },
        1,
      ),
    ).toBe('done');
  });

  it('follows the data, not the order things were saved', () => {
    // A mode is saved but gender is missing: still back to gender.
    expect(onboardingStep(justSignedUp, { mode: 'manual' }, 3)).toBe('gender');
  });
});
