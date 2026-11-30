import { z } from 'zod';
import {
  DETAIL_LIMITS,
  DRINKING,
  FAMILY_PLANS,
  HAS_CHILDREN,
  INTERESTS,
  LANGUAGES,
  PROMPTS,
  RELATIONSHIP_GOALS,
  RELIGIONS,
  SMOKING,
} from './profile-options.js';

// Every field is nullable in PATCH /me: sending null clears it.
const choice = <const K extends string>(
  o: { keys: [K, ...K[]] },
  message: string,
) => z.enum(o.keys, { error: message }).nullable();

const shortText = (message: string) =>
  z
    .string({ error: message })
    .trim()
    .max(DETAIL_LIMITS.textMax, {
      error: `Keep it under ${DETAIL_LIMITS.textMax} characters.`,
    })
    // Store an empty string as null, like any unanswered field.
    .transform((value) => value || null)
    .nullable();

const uniqueList = <T extends z.ZodType>(item: T, max: number, what: string) =>
  z
    .array(item)
    .max(max, { error: `Choose up to ${max} ${what}.` })
    .refine((values) => new Set(values).size === values.length, {
      error: 'Each option can only be chosen once.',
    });

export const profileDetailsSchema = z.object({
  relationshipGoal: choice(
    RELATIONSHIP_GOALS,
    'Choose what you are looking for.',
  ),
  heightCm: z
    .number({ error: 'Enter your height in centimetres.' })
    .int({ error: 'Enter your height in whole centimetres.' })
    .min(DETAIL_LIMITS.heightMinCm, { error: 'Enter a real height.' })
    .max(DETAIL_LIMITS.heightMaxCm, { error: 'Enter a real height.' })
    .nullable(),
  jobTitle: shortText('Enter your job.'),
  education: shortText('Enter your school or education.'),
  hometown: shortText('Enter your hometown.'),
  area: shortText('Enter your area.'),
  languages: uniqueList(
    z.enum(LANGUAGES.keys, { error: 'Choose from the listed languages.' }),
    DETAIL_LIMITS.languagesMax,
    'languages',
  ),
  religion: choice(RELIGIONS, 'Choose one of the options.'),
  drinking: choice(DRINKING, 'Choose one of the options.'),
  smoking: choice(SMOKING, 'Choose one of the options.'),
  hasChildren: choice(HAS_CHILDREN, 'Choose one of the options.'),
  familyPlans: choice(FAMILY_PLANS, 'Choose one of the options.'),
  interests: uniqueList(
    z.enum(INTERESTS.keys, { error: 'Choose from the listed interests.' }),
    DETAIL_LIMITS.interestsMax,
    'interests',
  ),
  prompts: z
    .array(
      z.strictObject({
        promptId: z.enum(PROMPTS.keys, {
          error: 'Choose a prompt from the list.',
        }),
        answer: z
          .string({ error: 'Write an answer.' })
          .trim()
          .min(1, { error: 'Write an answer.' })
          .max(DETAIL_LIMITS.promptAnswerMax, {
            error: `Keep your answer under ${DETAIL_LIMITS.promptAnswerMax} characters.`,
          }),
      }),
    )
    .max(DETAIL_LIMITS.promptsMax, {
      error: `Answer up to ${DETAIL_LIMITS.promptsMax} prompts.`,
    })
    .refine(
      (prompts) =>
        new Set(prompts.map((p) => p.promptId)).size === prompts.length,
      { error: 'Each prompt can only be answered once.' },
    ),
});

export type ProfileDetails = z.infer<typeof profileDetailsSchema>;

// In display order.
export const DETAIL_FIELDS = Object.keys(
  profileDetailsSchema.shape,
) as (keyof ProfileDetails)[];

export function pickDetails(source: ProfileDetails): ProfileDetails {
  return Object.fromEntries(
    DETAIL_FIELDS.map((field) => [field, source[field]]),
  ) as ProfileDetails;
}
