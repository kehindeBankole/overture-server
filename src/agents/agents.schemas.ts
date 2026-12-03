import { z } from 'zod';

export const conversationIdSchema = z.uuid({
  error: 'Invalid conversation id.',
});

export const agentStatusSchema = z.strictObject({
  status: z.enum(['active', 'paused'], {
    error: 'Status must be active or paused.',
  }),
});
export type AgentStatusBody = z.infer<typeof agentStatusSchema>;

export const conversationsQuerySchema = z.object({
  status: z
    .enum([
      'awaiting_you',
      'awaiting_them',
      'in_progress',
      'intro_suggested',
      'ended',
    ])
    .optional(),
});
export type ConversationsQuery = z.infer<typeof conversationsQuerySchema>;
