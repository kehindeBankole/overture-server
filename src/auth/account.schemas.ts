import { z } from 'zod';

export const changePasswordSchema = z
  .strictObject({
    currentPassword: z
      .string({ error: 'Enter your current password.' })
      .min(1, { error: 'Enter your current password.' }),
    // Length is checked in the service so it returns WEAK_PASSWORD, as sign-up and reset do.
    newPassword: z.string({ error: 'Enter a new password.' }),
  })
  .refine((body) => body.newPassword !== body.currentPassword, {
    path: ['newPassword'],
    error: 'Choose a password you are not using now.',
  });

export type ChangePassword = z.infer<typeof changePasswordSchema>;
