import { z } from 'zod';

const email = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address.' }).max(254));

export const requestCodeSchema = z.strictObject({ email });
export type RequestCode = z.infer<typeof requestCodeSchema>;

export const verifyCodeSchema = z.strictObject({
  email,
  code: z
    .string({ error: 'Enter the 6-digit code.' })
    .trim()
    .regex(/^\d{6}$/, { error: 'Enter the 6-digit code.' }),
});
export type VerifyCode = z.infer<typeof verifyCodeSchema>;

export const setPasswordSchema = z
  .strictObject({
    resetToken: z.string({ error: 'Start the reset again.' }).min(1),
    password: z
      .string({ error: 'Enter a new password.' })
      .min(1, { error: 'Enter a new password.' })
      .max(1024, { error: 'Use a shorter password.' }),
    confirmPassword: z.string({ error: 'Confirm your new password.' }),
  })
  // Attached to confirmPassword so the client shows the error under that field.
  .refine((body) => body.password === body.confirmPassword, {
    error: "Passwords don't match.",
    path: ['confirmPassword'],
  });
export type SetPassword = z.infer<typeof setPasswordSchema>;
