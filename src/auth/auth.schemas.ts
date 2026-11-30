import { z } from 'zod';
import {
  countrySchema,
  dateOfBirthSchema,
  displayNameSchema,
} from '../users/users.schemas.js';

export const MIN_PASSWORD_LENGTH = 8;

// Bump when the Community Rules text changes so new sign-ups accept the new version.
export const CURRENT_RULES_VERSION = '2026-11-27';

const email = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .toLowerCase() // one account per address, whatever the capitalisation
  .pipe(z.email({ error: 'Enter a valid email address.' }).max(254));

// Shape only. Strength is checked in the services so it gets its own error code
// (WEAK_PASSWORD), and so login still accepts passwords set under older rules.
const password = z
  .string({ error: 'Enter your password.' })
  .min(1, { error: 'Enter your password.' })
  .max(1024, { error: 'Use a shorter password.' });

export const credentialsSchema = z.strictObject({ email, password });
export type Credentials = z.infer<typeof credentialsSchema>;

export const registerSchema = z.strictObject({
  email,
  password,
  displayName: displayNameSchema,
  dateOfBirth: dateOfBirthSchema,
  country: countrySchema,
  // The version of the rules the user agreed to; stale clients are rejected.
  rulesVersion: z.literal(CURRENT_RULES_VERSION, {
    error: 'Agree to the latest Community Rules to continue.',
  }),
});
export type Registration = z.infer<typeof registerSchema>;

export const refreshSchema = z.strictObject({
  refreshToken: z.string({ error: 'Missing refresh token.' }).min(1),
});
export type RefreshBody = z.infer<typeof refreshSchema>;
