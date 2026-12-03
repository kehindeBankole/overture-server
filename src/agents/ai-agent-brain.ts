import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AI_CLIENT, type AiClient } from '../ai/ai-client.js';
import type { Env } from '../config/env.schema.js';
import type {
  AgentBrain,
  TurnInput,
  TurnOutput,
  VerdictInput,
  VerdictOutput,
} from './agent-brain.js';
import {
  TURN_INSTRUCTIONS,
  TurnSchema,
  VERDICT_INSTRUCTIONS,
  VerdictSchema,
} from './agent-prompts.js';

@Injectable()
export class AiAgentBrain implements AgentBrain {
  readonly enabled: boolean;
  readonly model: string;

  constructor(
    @Inject(AI_CLIENT) private readonly ai: AiClient,
    config: ConfigService<Env, true>,
  ) {
    this.enabled = ai.enabled;
    this.model =
      config.get('AI_AGENT_MODEL', { infer: true }) ??
      config.get('AI_MODEL', { infer: true }) ??
      ai.defaultModel;
  }

  turn(input: TurnInput): Promise<TurnOutput> {
    return this.ai.generate({
      model: this.model,
      system: TURN_INSTRUCTIONS,
      input: JSON.stringify(input),
      output: TurnSchema,
      maxTokens: 4_000,
    });
  }

  verdict(input: VerdictInput): Promise<VerdictOutput> {
    return this.ai.generate({
      model: this.model,
      system: VERDICT_INSTRUCTIONS,
      input: JSON.stringify(input),
      output: VerdictSchema,
      maxTokens: 4_000,
    });
  }
}
