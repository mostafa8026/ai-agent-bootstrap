import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { AxiosRequestConfig } from 'axios';
import { firstValueFrom } from 'rxjs';
import { BotTokenService } from './bot-token.service';

@Injectable()
export class BotApiService {
  constructor(
    private readonly http: HttpService,
    private readonly botTokenService: BotTokenService,
  ) {}

  private async withAuthConfig(
    telegramId?: number,
    config?: AxiosRequestConfig,
  ): Promise<AxiosRequestConfig | undefined> {
    if (!telegramId) return config;
    const token = await this.botTokenService.getToken(telegramId);
    if (!token) return config;
    return {
      ...(config ?? {}),
      headers: {
        ...(config?.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    };
  }

  async get<T>(url: string, telegramId?: number, config?: AxiosRequestConfig) {
    const finalConfig = await this.withAuthConfig(telegramId, config);
    return firstValueFrom(this.http.get<T>(url, finalConfig));
  }

  async post<T>(
    url: string,
    data?: any,
    telegramId?: number,
    config?: AxiosRequestConfig,
  ) {
    const finalConfig = await this.withAuthConfig(telegramId, config);
    return firstValueFrom(this.http.post<T>(url, data, finalConfig));
  }
}
