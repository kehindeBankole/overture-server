import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { AI_CLIENT, type AiClient } from './ai-client.js';
import { AnthropicClient } from './anthropic-client.js';

// One entry per AI_PROVIDER value.
const CLIENTS: Record<
  Env['AI_PROVIDER'],
  (config: ConfigService<Env, true>) => AiClient
> = {
  anthropic: (config) =>
    new AnthropicClient(config.get('ANTHROPIC_API_KEY', { infer: true })),
};

@Module({
  providers: [
    {
      provide: AI_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        CLIENTS[config.get('AI_PROVIDER', { infer: true })](config),
    },
  ],
  exports: [AI_CLIENT],
})
export class AiModule {}
