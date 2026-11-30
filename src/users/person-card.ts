import {
  DETAIL_FIELDS,
  pickDetails,
  type ProfileDetails,
} from './profile-details.js';
import { ageOn, type Gender } from './user.js';

// Built field by field, never by spreading a row, so private columns can't leak in
// when new ones are added.
export interface PersonCardDto {
  userId: string;
  displayName: string;
  age: number; // date of birth is never exposed
  // Null when showGenderOnProfile is false.
  gender: Gender | null;
  bio: string | null;
  // Signed URL, valid for 1 hour.
  photoUrl: string | null;
}

export interface PersonRow {
  id: string;
  displayName: string;
  dateOfBirth: string;
  gender: Gender;
  showGenderOnProfile: boolean;
  bio: string | null;
  // Storage key of the photo at position 0.
  photoKey: string | null;
}

// SELECT list producing a PersonRow from `users u`.
export const PERSON_COLUMNS = `
  u.id,
  u.display_name           AS "displayName",
  u.date_of_birth::text    AS "dateOfBirth", -- raw queries return a Date otherwise
  u.gender,
  u.show_gender_on_profile AS "showGenderOnProfile",
  u.bio,
  (SELECT p.storage_key FROM photos p
    WHERE p.user_id = u.id ORDER BY p.position LIMIT 1) AS "photoKey"`;

// photoUrl is passed in because signing row.photoKey is async.
export function toPersonCard(
  row: PersonRow,
  today: Date,
  photoUrl: string | null,
): PersonCardDto {
  return {
    userId: row.id,
    displayName: row.displayName,
    age: ageOn(row.dateOfBirth, today),
    gender: row.showGenderOnProfile ? row.gender : null,
    bio: row.bio,
    photoUrl,
  };
}

const snake = (field: string) =>
  field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

// Use together with PERSON_COLUMNS (alias `u`).
export const PERSON_DETAIL_COLUMNS = [
  ...DETAIL_FIELDS.map((field) => `u.${snake(field)} AS "${field}"`),
  `ARRAY(SELECT p.storage_key FROM photos p
          WHERE p.user_id = u.id ORDER BY p.position) AS "photoKeys"`,
].join(',\n  ');

export type PersonProfileRow = PersonRow &
  ProfileDetails & { photoKeys: string[] };

// Excludes email, date of birth and interestedIn, which is used for matching only and
// never shown to others.
export interface PersonProfileDto extends PersonCardDto, ProfileDetails {
  // Signed URLs, main photo first.
  photos: string[];
  // Up to 3 sentences. Empty in manual mode or when nothing is shared.
  reasons: string[];
}

export function toPersonProfile(
  row: PersonProfileRow,
  today: Date,
  photoUrls: string[],
  reasons: string[],
): PersonProfileDto {
  return {
    ...toPersonCard(row, today, photoUrls[0] ?? null),
    ...pickDetails(row),
    photos: photoUrls,
    reasons,
  };
}
