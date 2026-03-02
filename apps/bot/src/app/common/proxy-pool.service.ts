import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectBot } from 'nestjs-telegraf';
import { Telegraf, Context } from 'telegraf';
import { firstValueFrom } from 'rxjs';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import * as nodeHttp from 'http';
import * as https from 'https';

type ProxyPoolEntry = {
  id: number;
  url: string;
};

@Injectable()
export class ProxyPoolService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProxyPoolService.name);
  private readonly secret: string | null;
  private readonly refreshMs: number;
  private readonly directHttpAgent = new nodeHttp.Agent({
    keepAlive: true,
    keepAliveMsecs: 10_000,
  });
  private readonly directHttpsAgent = new https.Agent({
    keepAlive: true,
    keepAliveMsecs: 10_000,
  });
  private readonly agentCache = new Map<number, nodeHttp.Agent>();
  private proxies: ProxyPoolEntry[] = [];
  private currentIndex = -1;
  private lastFetchedAt = 0;
  private refreshing = false;
  private refreshTimer?: NodeJS.Timeout;
  private patched = false;

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
    @InjectBot() private readonly bot: Telegraf<Context>,
  ) {
    this.secret = this.config.get<string>('BOT_SERVICE_SECRET') ?? null;
    const refreshRaw = parseInt(
      this.config.get<string>('BOT_PROXY_REFRESH_MS', '60000'),
      10,
    );
    this.refreshMs = Number.isFinite(refreshRaw) && refreshRaw > 1000 ? refreshRaw : 60_000;
  }

  onModuleInit() {
    this.applyCurrentAgent();
    this.patchCallApi();

    if (!this.secret) {
      this.logger.warn('BOT_SERVICE_SECRET is not set; proxy pool is disabled.');
      return;
    }

    void this.refreshProxies(true);
    this.refreshTimer = setInterval(() => {
      void this.refreshProxies(false);
    }, this.refreshMs);
  }

  onModuleDestroy() {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }
  }

  private patchCallApi() {
    if (this.patched) return;
    this.patched = true;
    const original = this.bot.telegram.callApi.bind(this.bot.telegram);
    this.bot.telegram.callApi = async (method, payload, options) => {
      const proxyId = this.getCurrentProxy()?.id ?? null;
      try {
        const result = await original(method, payload, options);
        this.recordSuccess(proxyId);
        return result;
      } catch (error) {
        const { countAsFailure, rotate, reason } = this.classifyError(error);
        if (countAsFailure) {
          this.recordFailure(proxyId, reason);
          if (rotate) {
            this.rotateProxy(reason);
          }
        } else {
          this.recordSuccess(proxyId);
        }
        throw error;
      }
    };
  }

  private classifyError(error: unknown) {
    const code = (error as { response?: { error_code?: number } })?.response?.error_code;
    const reason = this.formatError(error);
    if (typeof code === 'number') {
      return { countAsFailure: code >= 500, rotate: code >= 500, reason };
    }
    return { countAsFailure: true, rotate: true, reason };
  }

  private formatError(error: unknown) {
    if (error instanceof Error) {
      return error.message.slice(0, 200);
    }
    if (typeof error === 'string') {
      return error.slice(0, 200);
    }
    return 'unknown error';
  }

  private applyCurrentAgent() {
    const current = this.getCurrentProxy();
    this.bot.telegram.options.agent = current ? this.getProxyAgent(current) : this.getDirectAgent();
  }

  private getDirectAgent(): nodeHttp.Agent {
    const apiRoot = this.bot.telegram.options.apiRoot ?? '';
    return apiRoot.startsWith('http://') ? this.directHttpAgent : this.directHttpsAgent;
  }

  private getProxyAgent(proxy: ProxyPoolEntry): nodeHttp.Agent {
    const cached = this.agentCache.get(proxy.id);
    if (cached) {
      return cached;
    }
    const agent = this.createAgent(proxy.url);
    this.agentCache.set(proxy.id, agent);
    return agent;
  }

  private createAgent(url: string): nodeHttp.Agent {
    const lower = url.trim().toLowerCase();
    if (lower.startsWith('socks')) {
      return new SocksProxyAgent(url);
    }
    return new HttpsProxyAgent(url);
  }

  private getCurrentProxy(): ProxyPoolEntry | null {
    if (this.currentIndex < 0 || this.currentIndex >= this.proxies.length) {
      return null;
    }
    return this.proxies[this.currentIndex] ?? null;
  }

  private rotateProxy(reason?: string) {
    if (this.proxies.length <= 1) {
      return;
    }
    const previous = this.getCurrentProxy();
    this.currentIndex = (this.currentIndex + 1) % this.proxies.length;
    const next = this.getCurrentProxy();
    if (next?.id !== previous?.id) {
      this.applyCurrentAgent();
      const reasonText = reason ? ` (${reason})` : '';
      this.logger.warn(`Switching Telegram proxy to #${next?.id}${reasonText}`);
    }
  }

  private recordSuccess(proxyId: number | null) {
    if (!proxyId || !this.secret) return;
    void this.reportResult(proxyId, { ok: true });
  }

  private recordFailure(proxyId: number | null, reason: string) {
    if (!proxyId || !this.secret) return;
    void this.reportResult(proxyId, { ok: false, error: reason });
  }

  private buildHeaders() {
    return this.secret ? { 'x-bot-secret': this.secret } : {};
  }

  private async reportResult(
    proxyId: number,
    payload: { ok: boolean; error?: string },
  ) {
    try {
      await firstValueFrom(
        this.http.post(`/proxies/${proxyId}/report`, payload, {
          headers: this.buildHeaders(),
        }),
      );
    } catch (error) {
      this.logger.debug(
        `Failed to report proxy result for #${proxyId}: ${
          (error as Error).message ?? 'unknown error'
        }`,
      );
    }
  }

  private async refreshProxies(force: boolean) {
    if (!this.secret) return;
    const now = Date.now();
    if (!force && now - this.lastFetchedAt < this.refreshMs) {
      return;
    }
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      const response = await firstValueFrom(
        this.http.get<ProxyPoolEntry[]>('/proxies/pool', {
          headers: this.buildHeaders(),
        }),
      );
      const items = Array.isArray(response.data) ? response.data : [];
      this.updateProxies(items);
      this.lastFetchedAt = now;
    } catch (error) {
      this.logger.warn(
        `Failed to refresh proxy pool: ${(error as Error).message ?? 'unknown error'}`,
      );
    } finally {
      this.refreshing = false;
    }
  }

  private updateProxies(items: ProxyPoolEntry[]) {
    const normalized = items
      .filter((item) => item && typeof item.id === 'number' && typeof item.url === 'string')
      .map((item) => ({ id: item.id, url: item.url.trim() }))
      .filter((item) => item.url.length > 0);
    const previousId = this.getCurrentProxy()?.id ?? null;
    this.proxies = normalized;
    const validIds = new Set(normalized.map((item) => item.id));
    for (const id of this.agentCache.keys()) {
      if (!validIds.has(id)) {
        this.agentCache.delete(id);
      }
    }
    if (this.proxies.length === 0) {
      this.currentIndex = -1;
      this.applyCurrentAgent();
      this.logger.warn('Proxy pool is empty; Telegram requests will go direct.');
      return;
    }
    if (previousId) {
      const existingIndex = this.proxies.findIndex((item) => item.id === previousId);
      if (existingIndex >= 0) {
        this.currentIndex = existingIndex;
        this.applyCurrentAgent();
        return;
      }
    }
    this.currentIndex = Math.floor(Math.random() * this.proxies.length);
    const selected = this.getCurrentProxy();
    if (selected) {
      this.applyCurrentAgent();
      this.logger.log(`Selected Telegram proxy #${selected.id}`);
    }
  }
}
