import type { z } from 'zod';

export interface AiRequest<Schema extends z.ZodType> {
  model: string;
  system: string;
  input: string;
  output: Schema;
  maxTokens: number;
}

// Everything the app asks a model goes through this, so a new provider is one class.
export interface AiClient {
  readonly enabled: boolean;
  readonly defaultModel: string;
  generate<Schema extends z.ZodType>(
    request: AiRequest<Schema>,
  ): Promise<z.infer<Schema>>;
}

export const AI_CLIENT = Symbol('AI_CLIENT');
