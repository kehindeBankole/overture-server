import { z } from 'zod';
import { REPORT_DETAILS_MAX_LENGTH, REPORT_REASONS } from './report.entity.js';

export const reportSchema = z.strictObject({
  reason: z.enum(REPORT_REASONS, { error: 'Choose a reason.' }),
  details: z
    .string()
    .trim()
    .max(REPORT_DETAILS_MAX_LENGTH, {
      error: `Keep it under ${REPORT_DETAILS_MAX_LENGTH} characters.`,
    })
    .transform((s) => s || null)
    .optional(),
  // Set when reporting from a chat; must be a message the reported person sent you.
  messageId: z.uuid({ error: 'Invalid message id.' }).optional(),
});
export type ReportBody = z.infer<typeof reportSchema>;

export const REPORT_REASON_LABELS: Record<
  (typeof REPORT_REASONS)[number],
  string
> = {
  fake_profile: 'Fake profile or catfishing',
  inappropriate_photos: 'Inappropriate photos',
  harassment: 'Harassment or threats',
  spam_or_scam: 'Spam or scam',
  underage: 'Might be under 18',
  offensive_messages: 'Offensive messages',
  other: 'Something else',
};
