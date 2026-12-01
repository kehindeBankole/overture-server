import { Controller, Get, Req, Res } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { InjectDisk, serveSignedUrl, StorageDisk } from '@nestjs/storage';
import type { Request, Response } from 'express';
import { PHOTOS_DISK } from '../photos/photo-urls.js';

// Serves signed links when STORAGE_DRIVER=local; with R2 the links go to R2 directly.
// Public because the signature is the permission, and an image view can't send a
// Bearer token anyway.
@Public()
@Controller('files')
export class FilesController {
  constructor(@InjectDisk(PHOTOS_DISK) private readonly disk: StorageDisk) {}

  @Get()
  // passthrough: serveSignedUrl sets headers on res while Nest still sends the returned stream.
  serve(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return serveSignedUrl(this.disk, { req, res });
  }
}
