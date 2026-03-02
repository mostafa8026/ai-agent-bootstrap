import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import { OpenAiGateway, ChatMessage, ChatCompletionResult } from './index';
import { OpenAiCache } from './openai-cache.entity';

@Injectable()
export class OpenAiService {
  private readonly gateway: OpenAiGateway | null;
  private readonly logger = new Logger(OpenAiService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(OpenAiCache)
    private readonly cacheRepository: Repository<OpenAiCache>
  ) {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY')?.trim();
    if (!apiKey) {
      this.gateway = null;
      return;
    }
    const timeout = parseInt(
      this.configService.get<string>('OPENAI_TIMEOUT', '8000'),
      10
    );
    this.gateway = new OpenAiGateway({
      apiKey,
      model: this.configService.get<string>('OPENAI_MODEL', 'gpt-4o-mini'),
      baseURL: this.configService.get<string>('OPENAI_BASE_URL'),
      timeoutMs: Number.isNaN(timeout) ? undefined : timeout,
    });
  }

  async chat(
    messages: ChatMessage[],
    options?: {
      maxTokens?: number;
      temperature?: number;
      cache?: boolean;
      cacheKey?: string;
    }
  ): Promise<ChatCompletionResult> {
    if (!this.gateway) {
      return { content: null, responseId: null };
    }

    const shouldCache = options?.cache !== false;
    const hash = shouldCache ? this.computeHash(messages, options) : null;

    if (hash) {
      const cached = await this.cacheRepository.findOne({ where: { hash } });
      if (cached) {
        this.logger.log(`OpenAI cache hit: ${hash}`);
        return { content: cached.content, responseId: cached.responseId };
      }
    }

    const result = await this.gateway.chatComplete(messages, options);
    if (result.responseId) {
      this.logger.log(`OpenAI response id=${result.responseId}`);
    }
    if (hash && result.content) {
      const entry = this.cacheRepository.create({
        hash,
        content: result.content,
        responseId: result.responseId ?? null,
      });
      await this.cacheRepository.save(entry);
    }
    return result;
  }

  private computeHash(
    messages: ChatMessage[],
    options?: { temperature?: number; cacheKey?: string }
  ): string {
    if (options?.cacheKey) return this.hashString(options.cacheKey);
    const payload = JSON.stringify({
      messages,
      temperature: options?.temperature,
      model: (this.gateway as any)?.model,
    });
    return this.hashString(payload);
  }

  private hashString(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }
}
