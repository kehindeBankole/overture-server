import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import type {
  ConversationsDto,
  MessageDto,
  MessagesPageDto,
} from './chat.dto.js';
import type { Reaction } from './message-reaction.entity.js';
import {
  historyQuerySchema,
  matchIdSchema,
  messageIdSchema,
  reactionSchema,
  sendMessageSchema,
  type HistoryQuery,
  type ReactionBody,
  type SendMessage,
} from './chat.schemas.js';
import { ChatService } from './chat.service.js';

// A conversation is identified by its match id; there is no chat without a match.
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(@CurrentUser() user: User): Promise<ConversationsDto> {
    return this.chat.conversations(user.id);
  }

  @Get(':matchId/messages')
  history(
    @CurrentUser() user: User,
    @Param('matchId', { schema: matchIdSchema }) matchId: string,
    @Query({ schema: historyQuerySchema }) query: HistoryQuery,
  ): Promise<MessagesPageDto> {
    return this.chat.history(user.id, matchId, query);
  }

  // A retry with the same clientMessageId returns the original message.
  @Post(':matchId/messages')
  async send(
    @CurrentUser() user: User,
    @Param('matchId', { schema: matchIdSchema }) matchId: string,
    @Body({ schema: sendMessageSchema }) body: SendMessage,
  ): Promise<{ message: MessageDto }> {
    const { message } = await this.chat.send(user.id, matchId, body);
    return { message };
  }

  @Post(':matchId/read')
  @HttpCode(204)
  async markRead(
    @CurrentUser() user: User,
    @Param('matchId', { schema: matchIdSchema }) matchId: string,
  ): Promise<void> {
    await this.chat.markRead(user.id, matchId);
  }

  // Sending the same reaction again removes it.
  @Post(':matchId/messages/:messageId/reaction')
  @HttpCode(200)
  react(
    @CurrentUser() user: User,
    @Param('matchId', { schema: matchIdSchema }) matchId: string,
    @Param('messageId', { schema: messageIdSchema }) messageId: string,
    @Body({ schema: reactionSchema }) body: ReactionBody,
  ): Promise<{
    messageId: string;
    reactions: { reaction: Reaction; fromMe: boolean }[];
  }> {
    return this.chat.react(user.id, matchId, messageId, body.reaction);
  }

  @Delete(':matchId/messages/:messageId/reaction')
  @HttpCode(200)
  unreact(
    @CurrentUser() user: User,
    @Param('matchId', { schema: matchIdSchema }) matchId: string,
    @Param('messageId', { schema: messageIdSchema }) messageId: string,
  ): Promise<{
    messageId: string;
    reactions: { reaction: Reaction; fromMe: boolean }[];
  }> {
    return this.chat.react(user.id, matchId, messageId, null);
  }
}
