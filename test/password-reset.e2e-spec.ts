import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import {
  clearMail,
  countMail,
  createTestApp,
  registration,
  resetDatabase,
  waitForMail,
} from './helpers.js';

describe('/auth/password-reset (e2e)', () => {
  let app: INestApplication<App>;
  let refreshToken: string;
  const http = () => request(app.getHttpServer());
  const base = '/auth/password-reset';

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    await clearMail('ada@example.com');
    await clearMail('nobody@example.com');
    const res = await http()
      .post('/auth/register')
      .send(registration())
      .expect(201);
    refreshToken = res.body.session.refreshToken;
  });

  afterEach(async () => {
    await app.close();
  });

  const requestCode = (email = 'ada@example.com') =>
    http().post(`${base}/request-code`).send({ email }).expect(200);

  const emailedCode = async () => {
    const mail = await waitForMail('ada@example.com');
    return /(\d{6})/.exec(mail.subject)![1];
  };

  const verify = (code: string) =>
    http().post(`${base}/verify-code`).send({ email: 'ada@example.com', code });

  const setPassword = (
    resetToken: string,
    password = 'brand new pass',
    confirmPassword = password,
  ) =>
    http()
      .post(`${base}/set-password`)
      .send({ resetToken, password, confirmPassword });

  it('full flow: code by email → reset token → new password → signed in', async () => {
    await requestCode('ADA@example.com'); // any capitalisation
    const code = await emailedCode();

    const verified = await verify(code).expect(200);
    const res = await setPassword(verified.body.resetToken).expect(200);
    expect(res.body).toEqual({
      session: expect.objectContaining({ accessToken: expect.any(String) }),
      isNewUser: false,
    });

    await http()
      .post('/auth/login')
      .send({ email: 'ada@example.com', password: 'brand new pass' })
      .expect(200);
    await http()
      .post('/auth/login')
      .send({ email: 'ada@example.com', password: 'correct horse' })
      .expect(401);
  });

  it('signs out every other device: old refresh tokens stop working', async () => {
    await requestCode();
    const { body } = await verify(await emailedCode()).expect(200);
    await setPassword(body.resetToken).expect(200);
    await http().post('/auth/refresh').send({ refreshToken }).expect(401);
  });

  it('answers 200 for an unknown email, and sends nothing', async () => {
    const res = await requestCode('nobody@example.com');
    expect(res.body).toEqual({ ok: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await countMail('nobody@example.com')).toBe(0);
  });

  it('never stores the code or token in plain text', async () => {
    await requestCode();
    const code = await emailedCode();
    const [row] = await app
      .get(DataSource)
      .query('SELECT code_hash FROM password_resets');
    expect(row.code_hash).not.toContain(code);
    expect(row.code_hash).toHaveLength(64); // HMAC-SHA256, hex
  });

  it('burns the code after 5 wrong guesses, even if the 6th is right', async () => {
    await requestCode();
    const code = await emailedCode();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const res = await verify(wrong).expect(400);
      expect(res.body.code).toBe('INVALID_RESET_CODE');
    }
    await verify(code).expect(400);
  });

  it('a code works once', async () => {
    await requestCode();
    const code = await emailedCode();
    await verify(code).expect(200);
    await verify(code).expect(400);
  });

  it('an expired code is rejected', async () => {
    await requestCode();
    const code = await emailedCode();
    await app
      .get(DataSource)
      .query(
        `UPDATE password_resets SET code_expires_at = now() - interval '1 minute'`,
      );
    await verify(code).expect(400);
  });

  it('a reset token works once', async () => {
    await requestCode();
    const { body } = await verify(await emailedCode()).expect(200);
    await setPassword(body.resetToken).expect(200);
    const res = await setPassword(body.resetToken).expect(400);
    expect(res.body.code).toBe('INVALID_RESET_TOKEN');
  });

  it('confirm password must match, with the message under confirmPassword', async () => {
    await requestCode();
    const { body } = await verify(await emailedCode()).expect(200);
    const res = await setPassword(
      body.resetToken,
      'brand new pass',
      'different pass',
    ).expect(400);
    expect(res.body.fields).toEqual([
      { path: 'confirmPassword', message: "Passwords don't match." },
    ]);
  });

  it('400 WEAK_PASSWORD under 8 characters, and the token still works afterwards', async () => {
    await requestCode();
    const { body } = await verify(await emailedCode()).expect(200);
    const res = await setPassword(body.resetToken, 'short').expect(400);
    expect(res.body.code).toBe('WEAK_PASSWORD');
    await setPassword(body.resetToken).expect(200);
  });
});
