import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDisk, StorageDisk } from '@nestjs/storage';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { MAX_PHOTOS, PhotoEntity } from './photo.entity.js';
import { PHOTOS_DISK, PhotoUrls } from './photo-urls.js';
import type { PhotosDto } from './photos.dto.js';
import { PhotosRepository } from './photos.repository.js';
import { processImage } from './process-image.js';

// Every mutation returns the full list so the client never has to merge.
@Injectable()
export class PhotosService {
  private readonly logger = new Logger(PhotosService.name);

  constructor(
    private readonly photos: PhotosRepository,
    private readonly urls: PhotoUrls,
    @InjectDisk(PHOTOS_DISK) private readonly disk: StorageDisk,
  ) {}

  async list(userId: string): Promise<PhotosDto> {
    const rows = await this.photos.findForUser(userId);
    return {
      photos: await Promise.all(
        rows.map(async (row) => ({
          id: row.id,
          url: await this.urls.urlFor(row.storageKey),
          position: row.position,
          width: row.width,
          height: row.height,
        })),
      ),
    };
  }

  // Processing (~100 ms) happens before taking the lock. The file is stored before the
  // row so a row never points at a missing file; if the insert fails, the file is removed.
  async add(userId: string, upload: Buffer): Promise<PhotosDto> {
    if ((await this.photos.countForUser(userId)) >= MAX_PHOTOS) {
      throw limitReached(); // fail before the expensive work
    }
    const image = await processImage(upload);
    const id = randomUUID();
    const folder = userFolder(userId, await this.photos.displayNameOf(userId));
    const storageKey = `users/${folder}/photos/${id}.jpg`;
    await this.disk.put(storageKey, image.buffer, {
      contentType: 'image/jpeg',
      // Keys are never reused, so clients may cache forever. "private" keeps it out of
      // shared caches.
      cacheControl: 'private, max-age=31536000, immutable',
    });

    try {
      await this.photos.withUserLock(userId, async (tx) => {
        const count = await tx.countBy(PhotoEntity, { userId });
        if (count >= MAX_PHOTOS) throw limitReached(); // checked again, under the lock
        await tx.insert(PhotoEntity, {
          id,
          userId,
          storageKey,
          position: count,
          width: image.width,
          height: image.height,
        });
      });
    } catch (error) {
      await this.deleteFile(storageKey);
      throw error;
    }
    return this.list(userId);
  }

  // Later photos move up so positions stay 0..n-1.
  async remove(userId: string, photoId: string): Promise<PhotosDto> {
    const storageKey = await this.photos.withUserLock(userId, async (tx) => {
      const photo = await tx.findOneBy(PhotoEntity, { id: photoId, userId });
      if (!photo) throw notFound();
      await tx.delete(PhotoEntity, { id: photo.id });
      await tx.query(
        `UPDATE photos SET position = position - 1
          WHERE user_id = $1 AND position > $2`,
        [userId, photo.position],
      );
      return photo.storageKey;
    });
    await this.deleteFile(storageKey); // after commit: the row is gone either way
    return this.list(userId);
  }

  // `photoIds` must be exactly the user's photos, each once. A stale list (a photo
  // added or deleted on another device) is refused rather than half-applied.
  async reorder(userId: string, photoIds: string[]): Promise<PhotosDto> {
    await this.photos.withUserLock(userId, async (tx) => {
      const current = await tx.findBy(PhotoEntity, { userId });
      const same =
        photoIds.length === current.length &&
        new Set(photoIds).size === photoIds.length &&
        current.every((photo) => photoIds.includes(photo.id));
      if (!same) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.PHOTO_ORDER_MISMATCH,
          'Your photos changed. Refresh and try again.',
        );
      }
      // One UPDATE for all photos: WITH ORDINALITY numbers the array 1, 2, 3...
      // The deferred unique index allows the positions to cross mid-statement.
      await tx.query(
        `UPDATE photos p SET position = o.n - 1
           FROM unnest($2::uuid[]) WITH ORDINALITY AS o(id, n)
          WHERE p.id = o.id AND p.user_id = $1`,
        [userId, photoIds],
      );
    });
    return this.list(userId);
  }

  // For account deletion: rows cascade, files don't.
  async storageKeysFor(userId: string): Promise<string[]> {
    return (await this.photos.findForUser(userId)).map((row) => row.storageKey);
  }

  // A failure leaves orphaned files, never broken rows, so it is only logged.
  async deleteFiles(storageKeys: string[]): Promise<void> {
    if (!storageKeys.length) return;
    try {
      await this.disk.delete(storageKeys);
    } catch (error) {
      this.logger.warn(
        `Could not delete ${storageKeys.length} files: ${String(error)}`,
      );
    }
  }

  private async deleteFile(storageKey: string): Promise<void> {
    try {
      await this.disk.delete(storageKey);
    } catch (error) {
      this.logger.warn(`Could not delete ${storageKey}: ${String(error)}`);
    }
  }
}

/**
 * Storage folder for a user's photos, e.g. "5d44d244-…-amara". The id makes it unique;
 * the name is only a label for people browsing the bucket. Keys are stored per photo,
 * so after a rename new photos go to a new folder and old ones keep working.
 */
export function userFolder(userId: string, displayName: string | null): string {
  const slug = (displayName ?? '')
    .normalize('NFKD') // "Adé" → "Ade" + accent mark...
    .replace(/[\u0300-\u036f]/g, '') // ...then drop the mark
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-') // spaces and symbols → one dash
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  return slug ? `${userId}-${slug}` : userId;
}

function limitReached() {
  return new AppException(
    HttpStatus.CONFLICT,
    ErrorCode.PHOTO_LIMIT_REACHED,
    `You can add up to ${MAX_PHOTOS} photos.`,
  );
}

function notFound() {
  return new AppException(
    HttpStatus.NOT_FOUND,
    ErrorCode.NOT_FOUND,
    'Photo not found.',
  );
}
