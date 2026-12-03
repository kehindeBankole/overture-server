import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { AiClient, AiRequest } from './ai-client.js';

export class AnthropicClient implements AiClient {
  readonly enabled: boolean;
  readonly defaultModel = 'claude-opus-5-5';
  private readonly client: Anthropic | null;

  constructor(apiKey: string | undefined) {
    this.enabled = Boolean(apiKey);
    this.client = apiKey
      ? new Anthropic({ apiKey, timeout: 120_000, maxRetries: 2 })
      : null;
  }

  async generate<Schema extends z.ZodType>(
    request: AiRequest<Schema>,
  ): Promise<z.infer<Schema>> {
    if (!this.client) throw new Error('No ANTHROPIC_API_KEY set');
    const response = await this.client.messages.parse({
      model: request.model,
      max_tokens: request.maxTokens,
      system: request.system,
      output_config: {
        effort: 'medium',
        format: zodOutputFormat(request.output),
      },
      messages: [{ role: 'user', content: request.input }],
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`Model declined: ${response.stop_details?.category}`);
    }
    if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
      throw new Error(`No usable answer (stop: ${response.stop_reason})`);
    }
    return response.parsed_output as z.infer<Schema>;
  }
}
