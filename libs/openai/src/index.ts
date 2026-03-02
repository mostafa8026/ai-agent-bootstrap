import OpenAI from 'openai';
export { OpenAiModule } from './openai.module';
export { OpenAiService } from './openai.service';

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export interface OpenAiGatewayConfig {
  apiKey: string;
  model?: string;
  baseURL?: string;
  timeoutMs?: number;
}

export interface ChatCompletionOptions {
  maxTokens?: number;
  temperature?: number;
}

export interface ChatCompletionResult {
  content: string | null;
  responseId: string | null;
}

export class OpenAiGateway {
  private readonly client: OpenAI;
  private readonly model: string;
  private readonly timeoutMs?: number;

  constructor(config: OpenAiGatewayConfig) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
    });
    this.model = config.model ?? 'gpt-4o-mini';
    this.timeoutMs = config.timeoutMs;
  }

  async chatComplete(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult> {
    const response = await this.client.chat.completions.create(
      {
        model: this.model,
        messages,
        max_tokens: options?.maxTokens ?? 80,
        temperature: options?.temperature ?? 0.4,
      },
      this.timeoutMs ? { timeout: this.timeoutMs } : undefined,
    );

    return {
      content: response.choices?.[0]?.message?.content ?? null,
      responseId: response.id ?? null,
    };
  }
}
