import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AI_CLIENT, type AiClient } from '../ai/ai-client.js';
import type { Env } from '../config/env.schema.js';
import type { RankedCandidate, Ranker, RankingRequest } from './ranker.js';
import { RANKING_INSTRUCTIONS, RankingOutput } from './ranking-prompt.js';

@Injectable()
export class AiRanker implements Ranker {
  readonly enabled: boolean;
  readonly model: string;

  constructor(
    @Inject(AI_CLIENT) private readonly ai: AiClient,
    config: ConfigService<Env, true>,
  ) {
    this.enabled = ai.enabled;
    this.model = config.get('AI_MODEL', { infer: true }) ?? ai.defaultModel;
  }

  async rank(request: RankingRequest): Promise<RankedCandidate[]> {
    const { ranking } = await this.ai.generate({
      model: this.model,
      system: RANKING_INSTRUCTIONS,
      input: JSON.stringify(request),
      output: RankingOutput,
      maxTokens: 16_000,
    });
    return ranking;
  }
}
