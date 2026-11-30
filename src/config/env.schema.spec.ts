import { envSchema } from './env.schema.js';

const valid = {
  DB_HOST: 'localhost',
  DB_USER: 'dating',
  DB_PASSWORD: 'secret',
  DB_NAME: 'ai_dating',
  JWT_SECRET: 'x'.repeat(32),
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'Test <test@example.com>',
  FILE_SIGNING_KEY: 'k'.repeat(32),
};

describe('envSchema', () => {
  it('applies defaults and turns numeric strings into numbers', () => {
    const env = envSchema.parse({ ...valid, DB_PORT: '6543' });
    expect(env.PORT).toBe(3000);
    expect(env.DB_PORT).toBe(6543);
  });

  it('fails when a required variable is missing', () => {
    const { DB_PASSWORD: _omitted, ...withoutPassword } = valid;
    const result = envSchema.safeParse(withoutPassword);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['DB_PASSWORD']);
  });

  it('needs RESEND_API_KEY when MAIL_PROVIDER=resend', () => {
    const result = envSchema.safeParse({ ...valid, MAIL_PROVIDER: 'resend' });
    expect(result.error?.issues[0].path).toEqual(['RESEND_API_KEY']);
    expect(
      envSchema.safeParse({
        ...valid,
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 're_x',
      }).success,
    ).toBe(true);
  });

  it('needs all four R2 settings when STORAGE_DRIVER=r2', () => {
    const result = envSchema.safeParse({ ...valid, STORAGE_DRIVER: 'r2' });
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([
      'R2_ACCOUNT_ID',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET',
    ]);
  });

  it('fails when a number is not a number', () => {
    expect(envSchema.safeParse({ ...valid, PORT: 'abc' }).success).toBe(false);
  });
});
