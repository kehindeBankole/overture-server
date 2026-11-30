import { Module } from '@nestjs/common';
import { PhotosModule } from '../photos/photos.module.js';
import { ChatRepository } from './chat.repository.js';
import { ChatService } from './chat.service.js';
import { ConversationsController } from './conversations.controller.js';

@Module({
  imports: [PhotosModule],
  controllers: [ConversationsController],
  providers: [ChatService, ChatRepository],
  exports: [ChatService], // used by Home for new matches and unread counts
})
export class ChatModule {}
