import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpenAiService } from '@app/openai';

@Injectable()
export class TitleGeneratorService {
  private readonly logger = new Logger(TitleGeneratorService.name);
  private readonly noTitleToken = '[[NO_TITLE]]';
  private readonly fallbackMaxLength = 100;

  constructor(
    private readonly configService: ConfigService,
    private readonly openAiService: OpenAiService
  ) {}

  async generateTitle(message: string): Promise<string> {
    const fallback = this.fallbackTitle(message);
    const apiKey = this.configService.get<string>('OPENAI_API_KEY', '').trim();
    if (!apiKey) {
      return fallback;
    }
    const model =
      this.configService.get<string>('OPENAI_MODEL', 'gpt-4o-mini').trim() ||
      'gpt-4o-mini';

    try {
      const result = await this.openAiService.chat(
        [
          {
            role: 'system',
            content:
              `You are generating a short, human-readable title for an admin support ticket message. Keep it under 8 words. If you cannot infer a meaningful title, respond with exactly: ${this.noTitleToken}`,
          },
          { role: 'user', content: message.slice(0, 1000) },
        ],
        { maxTokens: 30, temperature: 0.4 }
      );
      const choice = result.content ?? '';
      const cleaned = choice.trim().replace(/\s+/g, ' ');
      if (!cleaned || cleaned === this.noTitleToken) {
        return fallback;
      }
      return cleaned.length > 120 ? `${cleaned.slice(0, 120)}…` : cleaned;
    } catch (error) {
      const errMsg = (error as Error).message ?? 'unknown';
      this.logger.debug(`Title generation failed, using fallback: ${errMsg}`);
      return fallback;
    }
  }

  private fallbackTitle(message: string) {
    const trimmed = message.trim();
    if (!trimmed) return 'New message';
    const withoutBreaks = trimmed.replace(/\s+/g, ' ');
    return withoutBreaks.length > this.fallbackMaxLength
      ? `${withoutBreaks.slice(0, this.fallbackMaxLength)}…`
      : withoutBreaks;
  }
}
