import { Injectable } from '@nestjs/common';
import { InjectDisk, StorageDisk } from '@nestjs/storage';

export const PHOTOS_DISK = 'photos';

// The bucket is private and links expire after an hour, so a URL copied out of the app
// or kept by someone later blocked stops working. Signing is a local HMAC, cheap enough
// to do for every card.
@Injectable()
export class PhotoUrls {
  constructor(@InjectDisk(PHOTOS_DISK) private readonly disk: StorageDisk) {}

  async urlFor(storageKey: string): Promise<string>;
  async urlFor(storageKey: string | null): Promise<string | null>;
  async urlFor(storageKey: string | null): Promise<string | null> {
    return storageKey
      ? this.disk.signedUrl(storageKey, { expiresIn: '1h' })
      : null;
  }
}
