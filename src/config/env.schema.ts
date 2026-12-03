import { z } from 'zod';

// Every environment variable the app reads, validated at startup so a bad value fails
// at boot rather than inside the first request that needs it.
export const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3000),

    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().int().positive().default(5432),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    DB_NAME: z.string().min(1),

    // Signs access tokens (HS256 needs at least 32 bytes). Never commit a real one.
    JWT_SECRET: z.string().min(32),

    // resend: delivery through Resend's API. smtp: any SMTP server (Mailpit locally).
    MAIL_PROVIDER: z.enum(['resend', 'smtp']).default('smtp'),
    RESEND_API_KEY: z.string().min(1).optional(),
    SMTP_URL: z.url().optional(),
    MAIL_FROM: z.string().min(1),

    // r2: Cloudflare R2. local: a folder on disk, for tests and for working without R2.
    STORAGE_DRIVER: z.enum(['r2', 'local']).default('local'),
    R2_ACCOUNT_ID: z.string().min(1).optional(),
    R2_ACCESS_KEY_ID: z.string().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    R2_BUCKET: z.string().min(1).optional(),
    LOCAL_STORAGE_ROOT: z.string().min(1).default('./storage'),
    // Signs the app-served photo URLs of the local driver (R2 signs its own).
    FILE_SIGNING_KEY: z.string().min(32).optional(),
    // How phones reach this server, for links the server hands out (local photo URLs).
    PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),

    // Auth requests (sign-in, sign-up, password reset) allowed per minute per IP, to
    // slow down password guessing. The e2e config raises it.
    AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(10),

    // AI for the Discovery feed and agents. Without the provider's key the feed stays
    // newest first and agents stay idle.
    AI_PROVIDER: z.enum(['anthropic']).default('anthropic'),
    // Leave unset to use the provider's default model. AI_MODEL ranks the feed;
    // AI_AGENT_MODEL runs agent conversations, which make far more calls.
    AI_MODEL: z.string().min(1).optional(),
    AI_AGENT_MODEL: z.string().min(1).optional(),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
  })
  // Provider-specific settings are required only for the selected provider.
  .superRefine((env, ctx) => {
    if (env.MAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'Required when MAIL_PROVIDER=resend',
      });
    }
    if (env.STORAGE_DRIVER === 'r2') {
      for (const key of [
        'R2_ACCOUNT_ID',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
        'R2_BUCKET',
      ] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Required when STORAGE_DRIVER=r2',
          });
      }
    }
    if (env.STORAGE_DRIVER === 'local' && !env.FILE_SIGNING_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['FILE_SIGNING_KEY'],
        message: 'Required when STORAGE_DRIVER=local',
      });
    }
    if (env.MAIL_PROVIDER === 'smtp' && !env.SMTP_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'Required when MAIL_PROVIDER=smtp',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;
