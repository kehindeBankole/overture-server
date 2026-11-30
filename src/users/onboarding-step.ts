import type { DatingSettings } from '../dating-settings/dating-settings.service.js';
import type { Profile } from './user.js';

// The next onboarding screen the client should show after sign-up.
export type OnboardingStep =
  'gender' | 'interested_in' | 'photo' | 'dating_mode' | 'done';

// Derived from stored data rather than stored itself, so it can't drift from the data
// after an edit elsewhere. Agent consent has no step of its own because agent mode is
// only saved together with consent. A photo is required because Discover only shows
// people who have one. Agent boundaries are optional, so they never block.
export function onboardingStep(
  profile: Pick<Profile, 'gender' | 'interestedIn'>,
  settings: Pick<DatingSettings, 'mode'>,
  photoCount: number,
): OnboardingStep {
  if (profile.gender === null) return 'gender';
  if (profile.interestedIn.length === 0) return 'interested_in';
  if (photoCount === 0) return 'photo';
  if (settings.mode === null) return 'dating_mode';
  return 'done';
}
