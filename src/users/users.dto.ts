import type { DatingSettings } from '../dating-settings/dating-settings.service.js';
import type { PhotoDto } from '../photos/photos.dto.js';
import { pickDetails, type ProfileDetails } from './profile-details.js';
import { toPersonCard, type PersonCardDto } from './person-card.js';
import type { OnboardingStep } from './onboarding-step.js';
import type { FullProfile, Gender, Profile, ProfileStatus } from './user.js';

// Kept separate from the domain model and the entity so stored fields can't leak by
// accident.
export interface MeResponseDto {
  user: { id: string; email: string };
  profile: ProfileResponseDto;
  // In order; index 0 is the main photo.
  photos: PhotoDto[];
  // How others see this user in Discover. Null until name, birthday and gender are set.
  card: PersonCardDto | null;
  datingSettings: DatingSettings;
  onboardingStep: OnboardingStep;
}

export interface ProfileResponseDto extends ProfileDetails {
  status: ProfileStatus;
  displayName: string | null;
  dateOfBirth: string | null;
  // A date of birth can't change once set.
  dateOfBirthLocked: boolean;
  gender: Gender | null;
  showGenderOnProfile: boolean;
  interestedIn: Gender[];
  bio: string | null;
  country: string | null;
}

export function toProfileResponse(profile: FullProfile): ProfileResponseDto {
  return {
    ...pickDetails(profile),
    status: profile.status,
    displayName: profile.displayName,
    dateOfBirth: profile.dateOfBirth,
    dateOfBirthLocked: profile.dateOfBirth !== null,
    gender: profile.gender,
    showGenderOnProfile: profile.showGenderOnProfile,
    interestedIn: profile.interestedIn,
    bio: profile.bio,
    country: profile.country,
  };
}

export function toOwnCard(
  userId: string,
  profile: Profile,
  photoUrl: string | null,
): PersonCardDto | null {
  if (!profile.displayName || !profile.dateOfBirth || !profile.gender) {
    return null;
  }
  return toPersonCard(
    {
      id: userId,
      displayName: profile.displayName,
      dateOfBirth: profile.dateOfBirth,
      gender: profile.gender,
      showGenderOnProfile: profile.showGenderOnProfile,
      bio: profile.bio,
      photoKey: null, // the signed URL is passed in directly
    },
    new Date(),
    photoUrl,
  );
}
