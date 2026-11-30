import { z } from 'zod';
import { profileDetailsSchema } from './profile-details.js';
import { isCountryCode } from '../common/country.js';
import { GENDERS } from './user.js';

export const PROFILE_LIMITS = {
  displayNameMax: 50,
  bioMax: 500,
} as const;

// Error messages are shown to users as-is under the field, so write them for people.
const gender = z.enum(GENDERS, { error: 'Choose one of the options.' });

// Shared with sign-up so both endpoints apply the same rules.
export const displayNameSchema = z
  .string({ error: 'Enter your first name.' })
  .trim()
  .min(1, { error: 'Enter your first name.' })
  .max(PROFILE_LIMITS.displayNameMax, {
    error: `Keep your name under ${PROFILE_LIMITS.displayNameMax} characters.`,
  });

export const dateOfBirthSchema = z.iso.date({
  error: 'Enter a valid date of birth.',
});

export const countrySchema = z
  .string({ error: 'Choose your country.' })
  .trim()
  .toUpperCase()
  .refine(isCountryCode, { error: 'Choose your country.' });

// Shape rules only. Rules that need the stored profile, such as the date of birth
// lock, live in UsersService.
export const updateProfileSchema = z
  // Reject unknown keys rather than dropping them: blocks mass assignment and
  // surfaces typos.
  .strictObject({
    displayName: displayNameSchema,
    dateOfBirth: dateOfBirthSchema,
    country: countrySchema,
    gender,
    showGenderOnProfile: z.boolean({
      error: 'Choose whether to show this on your profile.',
    }),
    interestedIn: z
      .array(gender, { error: 'Choose who you want to meet.' })
      .min(1, { error: 'Choose at least one option.' })
      .max(GENDERS.length, { error: 'Choose up to three options.' })
      .refine((values) => new Set(values).size === values.length, {
        error: 'Each option can only be chosen once.',
      }),
    bio: z
      .string({ error: 'Your bio must be text.' })
      .trim()
      .max(PROFILE_LIMITS.bioMax, {
        error: `Keep your bio under ${PROFILE_LIMITS.bioMax} characters.`,
      }),
    ...profileDetailsSchema.shape,
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, {
    error: 'Nothing to update.',
  });

export type UpdateProfile = z.infer<typeof updateProfileSchema>;
