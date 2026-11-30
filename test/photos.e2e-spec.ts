import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  createTestApp,
  onboardedUser,
  registerUser,
  resetDatabase,
  testPhoto,
  uploadPhoto,
} from './helpers.js';

interface Photo {
  id: string;
  url: string;
  position: number;
  width: number;
  height: number;
}

describe('/me/photos (e2e)', () => {
  let app: INestApplication<App>;
  let token: string;

  beforeEach(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    token = await registerUser(app);
  });

  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const as = () => ({ Authorization: `Bearer ${token}` });
  const photosOf = async () =>
    (await http().get('/me/photos').set(as()).expect(200)).body
      .photos as Photo[];
  const addPhoto = async () =>
    (await uploadPhoto(app, token)).body.photos as Photo[];
  /** Downloads a signed link through the app's /files route (local storage driver). */
  const download = async (url: string) => {
    const { pathname, search } = new URL(url);
    const res = await http()
      .get(pathname + search)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    return res.body as Buffer;
  };

  it('stores an upload as a small JPEG with NO metadata (no location, no camera)', async () => {
    const [photo] = await addPhoto();
    expect(photo).toEqual({
      id: expect.any(String),
      url: expect.stringContaining('/files?'),
      position: 0,
      width: 1600, // 2000×1500 shrunk to fit 1600
      height: 1200,
    });

    const stored = await download(photo.url);
    const meta = await sharp(stored).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBe(1600);
    expect(meta.exif).toBeUndefined(); // EXIF is where GPS lives
    expect(stored.toString('latin1')).not.toContain('EXIF-MARKER-123');
    expect(stored.toString('latin1')).not.toContain('TestPhone');
  });

  it('never enlarges a small photo', async () => {
    const res = await uploadPhoto(
      app,
      token,
      await testPhoto({ width: 600, height: 800 }),
    );
    expect(res.body.photos[0]).toMatchObject({ width: 600, height: 800 });
  });

  it('a signed link stops working if tampered with', async () => {
    const [photo] = await addPhoto();
    const { pathname, search } = new URL(photo.url);
    await http()
      .get(pathname + search.replace(/signature=[^&]+/, 'signature=forged'))
      .expect(403);
  });

  it('refuses a file that is not an image, whatever its name says', async () => {
    const res = await http()
      .post('/me/photos')
      .set(as())
      .attach('photo', Buffer.from('%PDF-1.7 not a photo'), 'photo.jpg')
      .expect(415);
    expect(res.body.code).toBe('UNSUPPORTED_PHOTO');
  });

  it('refuses a file over 15 MB', async () => {
    const res = await http()
      .post('/me/photos')
      .set(as())
      .attach('photo', Buffer.alloc(16 * 1024 * 1024), 'huge.jpg')
      .expect(413);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
  });

  it('400 when no file is sent', async () => {
    const res = await http().post('/me/photos').set(as()).expect(400);
    expect(res.body.fields).toEqual([
      { path: 'photo', message: 'Choose a photo.' },
    ]);
  });

  it('allows 6 photos, refuses the 7th', async () => {
    for (let i = 0; i < 6; i++) await addPhoto();
    const res = await http()
      .post('/me/photos')
      .set(as())
      .attach('photo', await testPhoto(), 'photo.jpg')
      .expect(409);
    expect(res.body.code).toBe('PHOTO_LIMIT_REACHED');
  });

  it('two uploads at the same moment cannot make a 7th photo', async () => {
    for (let i = 0; i < 5; i++) await addPhoto();
    const photo = await testPhoto();
    const results = await Promise.all(
      [1, 2].map(() =>
        http().post('/me/photos').set(as()).attach('photo', photo, 'p.jpg'),
      ),
    );
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    expect(await photosOf()).toHaveLength(6);
  });

  it('deleting a photo moves the later ones up', async () => {
    await addPhoto();
    await addPhoto();
    const [first, second, third] = await addPhoto();
    const res = await http()
      .delete(`/me/photos/${first.id}`)
      .set(as())
      .expect(200);
    expect(res.body.photos.map((p: Photo) => [p.id, p.position])).toEqual([
      [second.id, 0],
      [third.id, 1],
    ]);
  });

  it('deleting someone else’s photo is a 404', async () => {
    const [mine] = await addPhoto();
    token = await registerUser(app, 'other@example.com');
    await http().delete(`/me/photos/${mine.id}`).set(as()).expect(404);
  });

  it('reorders: the first id becomes the main photo', async () => {
    await addPhoto();
    const [a, b] = await addPhoto();
    const res = await http()
      .put('/me/photos/order')
      .set(as())
      .send({ photoIds: [b.id, a.id] })
      .expect(200);
    expect(res.body.photos.map((p: Photo) => p.id)).toEqual([b.id, a.id]);
  });

  it('refuses a stale order (a photo missing from the list)', async () => {
    await addPhoto();
    const [a] = await addPhoto();
    const res = await http()
      .put('/me/photos/order')
      .set(as())
      .send({ photoIds: [a.id] })
      .expect(409);
    expect(res.body.code).toBe('PHOTO_ORDER_MISMATCH');
  });

  it('/me shows my photos and my card exactly as others see it', async () => {
    token = (
      await onboardedUser(app, {
        email: 'amara@example.com',
        displayName: 'Amara',
        gender: 'woman',
        interestedIn: ['man'],
      })
    ).token;
    const { body } = await http().get('/me').set(as()).expect(200);
    expect(body.photos).toHaveLength(1);
    expect(body.card).toEqual({
      userId: body.user.id,
      displayName: 'Amara',
      age: expect.any(Number),
      gender: 'woman',
      bio: null,
      photoUrl: body.photos[0].url,
    });
  });

  it('Discover only shows people with a photo, with a working photo link', async () => {
    const ada = await onboardedUser(app, {
      email: 'ada2@example.com',
      gender: 'woman',
      interestedIn: ['man'],
    });
    const bo = await onboardedUser(app, {
      email: 'bo@example.com',
      displayName: 'Bo',
      gender: 'man',
      interestedIn: ['woman'],
    });
    const feed = () =>
      http()
        .get('/discover')
        .set('Authorization', `Bearer ${ada.token}`)
        .expect(200);

    const [card] = (await feed()).body.cards;
    expect(card.displayName).toBe('Bo');
    expect((await sharp(await download(card.photoUrl)).metadata()).format).toBe(
      'jpeg',
    );

    // Bo deletes his only photo: he disappears from Discover.
    token = bo.token;
    const [photo] = await photosOf();
    await http().delete(`/me/photos/${photo.id}`).set(as()).expect(200);
    expect((await feed()).body.cards).toEqual([]);
  });
});
