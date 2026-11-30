// Domain types, free of Nest and TypeORM. Both User and Profile are stored on the
// same `users` row.
import type { ProfileDetails } from './profile-details.js';

// No password hash: it stays inside UsersRepository so it can't leak into a response
// or a log.
export interface User {
  id: string;
  email: string;
  rulesAcceptedAt: Date | null;
  rulesVersion: string | null;
}

export const GENDERS = ['woman', 'man', 'non_binary'] as const;
export type Gender = (typeof GENDERS)[number];

export type ProfileStatus = 'draft' | 'complete';

export interface Profile {
  userId: string;
  status: ProfileStatus;
  displayName: string | null;
  // 'YYYY-MM-DD' string rather than a Date, so time zones can't shift the birthday.
  dateOfBirth: string | null;
  gender: Gender | null;
  showGenderOnProfile: boolean;
  // Empty means not answered yet.
  interestedIn: Gender[];
  bio: string | null;
  // ISO 3166-1 alpha-2. Editable after sign-up because people move.
  country: string | null;
}

export type FullProfile = Profile & ProfileDetails;

export const MINIMUM_AGE = 18;

/** Whether the profile has the fields required to appear in Discover. */
export function isComplete(profile: Profile): boolean {
  return (
    profile.displayName !== null &&
    profile.dateOfBirth !== null &&
    profile.country !== null &&
    profile.gender !== null &&
    profile.interestedIn.length > 0
  );
}

/** Age in whole years on `today`, using UTC date parts only. */
export function ageOn(dateOfBirth: string, today: Date): number {
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  let age = today.getUTCFullYear() - year;
  const hadBirthdayThisYear =
    today.getUTCMonth() + 1 > month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() >= day);
  if (!hadBirthdayThisYear) age -= 1;
  return age;
}
