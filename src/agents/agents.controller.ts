import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import type {
  AgentConversationDetailDto,
  AgentConversationDto,
  AgentMessageDto,
  AgentStatusDto,
  IntroResultDto,
  TakeOverDto,
} from './agents.dto.js';
import {
  agentStatusSchema,
  conversationIdSchema,
  conversationsQuerySchema,
  type AgentStatusBody,
  type ConversationsQuery,
} from './agents.schemas.js';
import { AgentsService } from './agents.service.js';

@Controller('agent')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  status(@CurrentUser() user: User): Promise<AgentStatusDto> {
    return this.agents.status(user.id);
  }

  @Patch()
  setStatus(
    @CurrentUser() user: User,
    @Body({ schema: agentStatusSchema }) body: AgentStatusBody,
  ): Promise<AgentStatusDto> {
    return this.agents.setStatus(user.id, body.status);
  }

  @Get('conversations')
  list(
    @CurrentUser() user: User,
    @Query({ schema: conversationsQuerySchema }) query: ConversationsQuery,
  ): Promise<AgentConversationDto[]> {
    return this.agents.list(user.id, query);
  }

  @Get('conversations/:id')
  detail(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<AgentConversationDetailDto> {
    return this.agents.detail(user.id, id);
  }

  @Get('conversations/:id/messages')
  messages(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<AgentMessageDto[]> {
    return this.agents.messages(user.id, id);
  }

  @Post('conversations/:id/start')
  @HttpCode(200)
  start(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<AgentConversationDetailDto> {
    return this.agents.start(user.id, id);
  }

  @Post('conversations/:id/skip')
  @HttpCode(204)
  skip(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<void> {
    return this.agents.skip(user.id, id);
  }

  @Post('conversations/:id/stop')
  @HttpCode(204)
  stop(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<void> {
    return this.agents.stop(user.id, id);
  }

  @Post('conversations/:id/take-over')
  @HttpCode(200)
  takeOver(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<TakeOverDto> {
    return this.agents.takeOver(user.id, id);
  }

  @Post('conversations/:id/intro')
  @HttpCode(200)
  requestIntro(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<IntroResultDto> {
    return this.agents.requestIntro(user.id, id);
  }

  @Post('conversations/:id/intro/dismiss')
  @HttpCode(204)
  dismissIntro(
    @CurrentUser() user: User,
    @Param('id', { schema: conversationIdSchema }) id: string,
  ): Promise<void> {
    return this.agents.dismissIntro(user.id, id);
  }
}
