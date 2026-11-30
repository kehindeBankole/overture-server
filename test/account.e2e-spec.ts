import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { createTestApp, onboardedUser, resetDatabase } from './helpers.js';

describe('account: change password, delete account (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
  });

  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const login = (email: string, password: string) =>
    http().post('/auth/login').send({ email, password });
  // registration() in helpers signs everyone up with this password.
  const PASSWORD = 'correct horse';

  describe('POST /me/password', () => {
    const change = (token: string, body: object) =>
      http()
        .post('/me/password')
        .set('Authorization', `Bearer ${token}`)
        .send(body);

    it('changes the password, returns a new session, signs out other devices', async () => {
      const ada = await onboardedUser(app, {
        email: 'ada@example.com',
        gender: 'woman',
        interestedIn: ['man'],
      });
      const otherDevice = (await login('ada@example.com', PASSWORD).expect(200))
        .body.session.refreshToken;

      const res = await change(ada.token, {
        currentPassword: PASSWORD,
        newPassword: 'a brand new secret',
      }).expect(200);
      expect(res.body.session).toEqual({
        accessToken: expect.any(String),
        expiresIn: expect.any(Number),
        refreshToken: expect.any(String),
      });

      await login('ada@example.com', PASSWORD).expect(401);
      await login('ada@example.com', 'a brand new secret').expect(200);
      await http()
        .post('/auth/refresh')
        .send({ refreshToken: otherDevice })
        .expect(401);
      // This device carries on with the session it just got.
      await http()
        .post('/auth/refresh')
        .send({ refreshToken: res.body.session.refreshToken })
        .expect(200);
    });

    it('wrong current password is a 400, not a 401 (the app must not log out)', async () => {
      const { token } = await onboardedUser(app, {
        email: 'ada@example.com',
        gender: 'woman',
        interestedIn: ['man'],
      });
      const res = await change(token, {
        currentPassword: 'not it',
        newPassword: 'a brand new secret',
      }).expect(400);
      expect(res.body).toMatchObject({
        code: 'INVALID_CURRENT_PASSWORD',
        fields: [{ path: 'currentPassword' }],
      });
      await login('ada@example.com', PASSWORD).expect(200); // unchanged
    });

    it('refuses a short new password, and the same password again', async () => {
      const { token } = await onboardedUser(app, {
        email: 'ada@example.com',
        gender: 'woman',
        interestedIn: ['man'],
      });
      const weak = await change(token, {
        currentPassword: PASSWORD,
        newPassword: 'short',
      }).expect(400);
      expect(weak.body.code).toBe('WEAK_PASSWORD');

      const same = await change(token, {
        currentPassword: PASSWORD,
        newPassword: PASSWORD,
      }).expect(400);
      expect(same.body.fields).toEqual([
        {
          path: 'newPassword',
          message: 'Choose a password you are not using now.',
        },
      ]);
    });
  });

  describe('DELETE /me', () => {
    it('deletes the account, its photos (files too), likes and matches', async () => {
      const ada = await onboardedUser(app, {
        email: 'ada@example.com',
        gender: 'woman',
        interestedIn: ['man'],
      });
      const bo = await onboardedUser(app, {
        email: 'bo@example.com',
        displayName: 'Bo',
        gender: 'man',
        interestedIn: ['woman'],
      });
      for (const [from, to] of [
        [ada, bo],
        [bo, ada],
      ]) {
        await http()
          .post(`/discover/${to.id}/like`)
          .set('Authorization', `Bearer ${from.token}`)
          .expect(200);
      }
      const storageDir = join(
        tmpdir(),
        'ai-dating-e2e-storage',
        'users',
        `${ada.id}-ada`, // the folder is the id plus the name
        'photos',
      );
      expect(await readdir(storageDir)).toHaveLength(1);

      await http()
        .delete('/me')
        .set('Authorization', `Bearer ${ada.token}`)
        .expect(204);

      const db = app.get(DataSource);
      const count = async (sql: string) =>
        Number((await db.query(sql, [ada.id]))[0].n);
      expect(await count('SELECT count(*) AS n FROM users WHERE id = $1')).toBe(
        0,
      );
      expect(
        await count('SELECT count(*) AS n FROM photos WHERE user_id = $1'),
      ).toBe(0);
      expect(
        await count(
          'SELECT count(*) AS n FROM swipes WHERE swiper_id = $1 OR target_id = $1',
        ),
      ).toBe(0);
      expect(
        await count(
          'SELECT count(*) AS n FROM matches WHERE user_a_id = $1 OR user_b_id = $1',
        ),
      ).toBe(0);
      // The file is gone too (the disk removes the emptied folder as well).
      expect(await readdir(storageDir).catch(() => [])).toHaveLength(0);

      // Her old token stops working at once, and she can't log in.
      await http()
        .get('/me')
        .set('Authorization', `Bearer ${ada.token}`)
        .expect(401);
      await login('ada@example.com', PASSWORD).expect(401);

      // Bo's match with her is gone.
      const matches = await http()
        .get('/matches')
        .set('Authorization', `Bearer ${bo.token}`)
        .expect(200);
      expect(matches.body.matches).toEqual([]);
    });

    it('frees the email: the same address can sign up again', async () => {
      const { token } = await onboardedUser(app, {
        email: 'ada@example.com',
        gender: 'woman',
        interestedIn: ['man'],
      });
      await http()
        .delete('/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(204);
      await onboardedUser(app, {
        email: 'ada@example.com',
        gender: 'woman',
        interestedIn: ['man'],
      });
    });
  });
});
