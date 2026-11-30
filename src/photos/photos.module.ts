import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesController } from '../storage/files.controller.js';
import { PhotoEntity } from './photo.entity.js';
import { PhotoUrls } from './photo-urls.js';
import { PhotosController } from './photos.controller.js';
import { PhotosRepository } from './photos.repository.js';
import { PhotosService } from './photos.service.js';

// The storage disk comes from StorageModule, imported in AppModule.
@Module({
  imports: [TypeOrmModule.forFeature([PhotoEntity])],
  controllers: [PhotosController, FilesController],
  providers: [PhotosService, PhotosRepository, PhotoUrls],
  exports: [PhotosService, PhotosRepository, PhotoUrls],
})
export class PhotosModule {}
