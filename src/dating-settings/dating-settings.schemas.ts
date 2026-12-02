import { z } from 'zod';
import {
  DATING_MODES,
  LOOKING_FOR_MAX,
  SHARED_TOPICS,
} from './dating-settings.entity.js';

// Bump when the agent consent text changes; users must then consent again.
export const CURRENT_AGENT_CONSENT_VERSION = '2026-11-27';

// Partial update. agentConsentAt is set by the server, never accepted from the client.
export const updateDatingSettingsSchema = z
  .strictObject({
    mode: z.enum(DATING_MODES, { error: 'Choose how you want to date.' }),
    agentOptIn: z.boolean({ error: 'Choose whether to turn on your agent.' }),
    agentConsentVersion: z.literal(CURRENT_AGENT_CONSENT_VERSION, {
      error: 'Agree to the latest agent terms to continue.',
    }),
    sharedTopics: z
      .array(z.enum(SHARED_TOPICS, { error: 'Choose from the listed topics.' }))
      .max(SHARED_TOPICS.length)
      .refine((topics) => new Set(topics).size === topics.length, {
        error: 'Each topic can only be chosen once.',
      }),
    lookingFor: z
      .string({ error: 'Describe what you are looking for in text.' })
      .trim()
      .max(LOOKING_FOR_MAX, {
        error: `Keep it under ${LOOKING_FOR_MAX} characters.`,
      })
      .nullable()
      .transform((text) => text || null),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, {
    error: 'Nothing to update.',
  })
  // Turning the agent on is consent, so it must name the terms version agreed to.
  .refine(
    (body) =>
      body.agentOptIn !== true || body.agentConsentVersion !== undefined,
    {
      error: 'Agree to the latest agent terms to continue.',
      path: ['agentConsentVersion'],
    },
  );
export type UpdateDatingSettings = z.infer<typeof updateDatingSettingsSchema>;
