import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import type { User } from '../users/user.js';
import { MAX_PHOTOS } from './photo.entity.js';
import type { PhotosDto } from './photos.dto.js';
import { PhotosService } from './photos.service.js';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // fits a full-size iPhone photo

const photoIdSchema = z.uuid({ error: 'Invalid photo id.' });
const reorderSchema = z.strictObject({
  photoIds: z
    .array(z.uuid({ error: 'Invalid photo id.' }), {
      error: 'Send your photo ids in order.',
    })
    .min(1)
    .max(MAX_PHOTOS),
});
type Reorder = z.infer<typeof reorderSchema>;

@Controller('me/photos')
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Get()
  list(@CurrentUser() user: User): Promise<PhotosDto> {
    return this.photos.list(user.id);
  }

  // Field name "photo". Kept in memory because it is resized before anything is stored;
  // larger files are cut off mid-upload with 413.
  @Post()
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  add(
    @CurrentUser() user: User,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<PhotosDto> {
    if (!file) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.VALIDATION_FAILED,
        'Choose a photo.',
        [{ path: 'photo', message: 'Choose a photo.' }],
      );
    }
    return this.photos.add(user.id, file.buffer);
  }

  @Put('order')
  reorder(
    @CurrentUser() user: User,
    @Body({ schema: reorderSchema }) body: Reorder,
  ): Promise<PhotosDto> {
    return this.photos.reorder(user.id, body.photoIds);
  }

  @Delete(':photoId')
  remove(
    @CurrentUser() user: User,
    @Param('photoId', { schema: photoIdSchema }) photoId: string,
  ): Promise<PhotosDto> {
    return this.photos.remove(user.id, photoId);
  }
}
