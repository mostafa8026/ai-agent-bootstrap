import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { InjectRepository } from '@nestjs/typeorm';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { join } from 'path';
import { In, Repository } from 'typeorm';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { DonationCurrency, DonationKind, DonationStatus } from './donation.types';
import { DonationOption } from './entities/donation-option.entity';
import { DonationTransaction } from './entities/donation-transaction.entity';
import { CreateDonationDto } from './dto/create-donation.dto';
import { UpdateDonationOptionsDto, DonationOptionInput } from './dto/update-options.dto';
import { SubmitTetherDto } from './dto/submit-tether.dto';
import { SettingsService } from '../settings/settings.service';
import { OutboundMessagesService } from '../tickets/outbound-messages.service';

type TransactionFilters = {
  userId?: number;
  status?: DonationStatus;
  currency?: DonationCurrency;
  from?: Date;
  to?: Date;
  minAmount?: number;
  maxAmount?: number;
};

type TetherTransferCandidate = {
  hash: string;
  amount: number;
  toAddress?: string | null;
  timestamp?: number | null;
  raw?: unknown;
};

@Injectable()
export class DonationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DonationsService.name);
  private pollTimer?: NodeJS.Timeout;
  private pollRunning = false;
  private readonly tetherPollIntervalMs: number;
  private readonly tetherPendingTimeoutMinutes: number;
  private vazirmatnFontFaceCss?: string;
  private readonly adminPanelBase = (
    process.env.ADMIN_PANEL_URL || 'http://localhost:4400/area55'
  ).replace(/\/$/, '');
  private readonly adminNotificationChatIds = (
    process.env.ADMIN_NOTIFICATION_CHAT_IDS ?? ''
  )
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((chatId) => Number.isFinite(chatId)) as number[];

  constructor(
    @InjectRepository(DonationOption)
    private readonly donationOptionsRepository: Repository<DonationOption>,
    @InjectRepository(DonationTransaction)
    private readonly donationTransactionsRepository: Repository<DonationTransaction>,
    private readonly usersService: UsersService,
    private readonly settingsService: SettingsService,
    private readonly outboundMessagesService: OutboundMessagesService,
    private readonly configService: ConfigService,
  ) {
    const pollInterval = parseInt(
      this.configService.get<string>('TETHER_POLL_INTERVAL_MS', '15000'),
      10,
    );
    this.tetherPollIntervalMs =
      Number.isFinite(pollInterval) && pollInterval > 0
        ? Math.max(5000, pollInterval)
        : 15000;
    const timeoutMinutes = parseInt(
      this.configService.get<string>('TETHER_PENDING_TIMEOUT_MINUTES', '30'),
      10,
    );
    this.tetherPendingTimeoutMinutes =
      Number.isFinite(timeoutMinutes) && timeoutMinutes > 0
        ? timeoutMinutes
        : 30;
  }

  onModuleInit() {
    if (this.tetherPollIntervalMs <= 0) {
      return;
    }
    this.pollTimer = setInterval(() => {
      void this.pollPendingTether();
    }, this.tetherPollIntervalMs);
  }

  onModuleDestroy() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }

  async listOptions() {
    await this.ensureDefaultOptions();
    const options = await this.donationOptionsRepository.find({
      where: { active: true },
      order: { sortOrder: 'ASC', id: 'ASC' },
    });
    return options.map((option) => this.serializeOption(option));
  }

  async updateOptions(dto: UpdateDonationOptionsDto) {
    const options = (dto.options ?? []).map((option, idx) => this.normalizeOptionInput(option, idx));
    if (!options.length) {
      throw new BadRequestException('At least one donation option is required');
    }
    const saved = await this.donationOptionsRepository.save(options);
    const keepIds = saved.map((opt) => opt.id).filter(Boolean);
    if (keepIds.length) {
      await this.donationOptionsRepository
        .createQueryBuilder()
        .update()
        .set({ active: false })
        .where('id NOT IN (:...ids)', { ids: keepIds })
        .execute();
    }
    return this.listOptions();
  }

  async createDonation(dto: CreateDonationDto) {
    const user = await this.usersService.findByTelegramId(dto.telegramId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const option = await this.donationOptionsRepository.findOne({
      where: { id: dto.optionId, active: true },
    });
    if (!option) {
      throw new NotFoundException('Donation option not found');
    }
    const optionTitles = this.normalizeTitle(option.title);
    const optionTitle = this.pickTitle(optionTitles, user.languageCode);

    const currency: DonationCurrency =
      dto.currency === 'usd' || dto.currency === 'toman'
        ? dto.currency
        : user.donationCurrency || 'toman';
    const amount =
      currency === 'usd'
        ? Number(option.amountUsd ?? 0)
        : Number(option.amountToman ?? 0);

    if (!amount || Number.isNaN(amount)) {
      throw new BadRequestException('Amount is not configured for this currency');
    }

    if (currency === 'usd') {
      const transaction = await this.createTetherTransaction({
        user,
        amount,
        kind: 'donation',
        option,
        title: optionTitle,
        metadata: {
          optionTitle,
          optionTitles,
        },
      });
      return this.serializeTransaction(transaction);
    }

    const transaction = await this.createZarinpalTransaction({
      user,
      amount,
      kind: 'donation',
      option,
      title: optionTitle,
      metadata: {
        optionTitle,
        optionTitles,
      },
    });
    return this.serializeTransaction(transaction);
  }

  async submitTetherHash(transactionId: number, dto: SubmitTetherDto) {
    const transaction = await this.donationTransactionsRepository.findOne({
      where: { id: transactionId },
      relations: ['user', 'option'],
    });
    if (!transaction) {
      throw new NotFoundException('Donation not found');
    }
    if (transaction.provider !== 'tether') {
      throw new BadRequestException('This donation is not a tether payment');
    }
    const metadataNetwork =
      dto.network ??
      ((transaction.metadata as Record<string, unknown>)?.network as string | undefined);
    transaction.reference = dto.txHash;
    transaction.metadata = {
      ...(transaction.metadata ?? {}),
      txHash: dto.txHash,
      network: metadataNetwork,
    };

    const verification = await this.verifyTetherTransaction(
      dto.txHash,
      Number(transaction.amount),
      (transaction.metadata as { walletAddress?: string })?.walletAddress,
      metadataNetwork,
    );
    if (verification.confirmed) {
      transaction.status = 'completed';
      transaction.completedAt = new Date();
      transaction.metadata = { ...(transaction.metadata ?? {}), verification };
    } else if (verification.failed) {
      transaction.status = 'failed';
      transaction.metadata = { ...(transaction.metadata ?? {}), verification };
    } else {
      transaction.metadata = { ...(transaction.metadata ?? {}), verification };
    }
    await this.donationTransactionsRepository.save(transaction);
    if (verification.confirmed) {
      await this.handleCompletedTransaction(transaction);
    }
    return {
      transaction: this.serializeTransaction(transaction),
      verification,
    };
  }

  async verifyZarinpal(authority: string, statusParam?: string) {
    const transaction = await this.donationTransactionsRepository.findOne({
      where: { reference: authority, provider: 'zarinpal' },
      relations: ['user', 'option'],
    });
    if (!transaction) {
      throw new NotFoundException('Donation not found');
    }
    const gatewayStatus = statusParam?.toLowerCase();
    if (gatewayStatus && gatewayStatus !== 'ok') {
      transaction.status = 'failed';
      await this.donationTransactionsRepository.save(transaction);
      return { transaction, success: false, error: 'Gateway rejected' };
    }

    const verified = await this.verifyZarinpalPayment(
      authority,
      this.resolveZarinpalAmountRial(transaction),
    );
    if (verified.ok) {
      transaction.status = 'completed';
      transaction.completedAt = new Date();
      transaction.metadata = { ...(transaction.metadata ?? {}), refId: verified.refId };
    } else {
      transaction.status = 'failed';
      transaction.metadata = {
        ...(transaction.metadata ?? {}),
        error: verified.error ?? 'Verification failed',
      };
    }
    await this.donationTransactionsRepository.save(transaction);
    if (verified.ok) {
      await this.handleCompletedTransaction(transaction);
    }
    return {
      transaction,
      success: verified.ok,
      error: verified.ok ? undefined : verified.error ?? 'Verification failed',
    };
  }

  async listTransactions(skip = 0, take = 50, filters?: TransactionFilters) {
    const qb = this.donationTransactionsRepository
      .createQueryBuilder('donation')
      .leftJoinAndSelect('donation.user', 'user')
      .leftJoinAndSelect('donation.option', 'option')
      .orderBy('donation.createdAt', 'DESC')
      .skip(skip)
      .take(take);

    qb.andWhere('donation.kind = :kind', { kind: 'donation' });

    if (filters?.userId) {
      qb.andWhere('donation.userId = :userId', { userId: filters.userId });
    }
    if (filters?.status) {
      qb.andWhere('donation.status = :status', { status: filters.status });
    }
    if (filters?.currency) {
      qb.andWhere('donation.currency = :currency', { currency: filters.currency });
    }
    if (filters?.from) {
      qb.andWhere('donation.createdAt >= :from', { from: filters.from });
    }
    if (filters?.to) {
      qb.andWhere('donation.createdAt <= :to', { to: filters.to });
    }
    if (filters?.minAmount !== undefined) {
      qb.andWhere('donation.amount >= :minAmount', { minAmount: filters.minAmount });
    }
    if (filters?.maxAmount !== undefined) {
      qb.andWhere('donation.amount <= :maxAmount', { maxAmount: filters.maxAmount });
    }

    const [data, total] = await qb.getManyAndCount();
    return {
      data: data.map((item) => this.serializeTransaction(item)),
      total,
    };
  }

  async findTransactionById(id: number) {
    const transaction = await this.donationTransactionsRepository.findOne({
      where: { id, kind: 'donation' },
      relations: ['user', 'option'],
    });
    if (!transaction) {
      throw new NotFoundException('Donation not found');
    }
    return this.serializeTransaction(transaction);
  }

  async topDonors(limit = 100) {
    const settings = await this.settingsService.findAll();
    const usdRate = Number(settings.donationUsdToTomanRate || 60000) || 60000;
    const rows = await this.donationTransactionsRepository
      .createQueryBuilder('donation')
      .select('donation.userId', 'userId')
      .addSelect('SUM(donation.amount)', 'total')
      .addSelect('donation.currency', 'currency')
      .addSelect('user.telegramId', 'telegramId')
      .addSelect('user.username', 'username')
      .addSelect('user.displayName', 'displayName')
      .innerJoin('donation.user', 'user')
      .where('donation.status = :status', { status: 'completed' })
      .andWhere('donation.kind = :kind', { kind: 'donation' })
      .groupBy('donation.userId')
      .addGroupBy('donation.currency')
      .addGroupBy('user.telegramId')
      .addGroupBy('user.username')
      .addGroupBy('user.displayName')
      .orderBy('SUM(donation.amount)', 'DESC')
      .limit(limit * 2)
      .getRawMany<{
        userId: number;
        total: string;
        currency: DonationCurrency;
        telegramId: number;
        username?: string;
        displayName?: string;
      }>();

    const aggregated = new Map<
      number,
      {
        userId: number;
        telegramId: number;
        username?: string;
        displayName?: string;
        totalToman: number;
        totalUsd: number;
      }
    >();

    for (const row of rows) {
      const entry =
        aggregated.get(row.userId) ??
        {
          userId: row.userId,
          telegramId: row.telegramId,
          username: row.username ?? undefined,
          displayName: row.displayName ?? undefined,
          totalToman: 0,
          totalUsd: 0,
        };
      if (row.currency === 'usd') {
        entry.totalUsd += Number(row.total ?? 0);
      } else {
        entry.totalToman += Number(row.total ?? 0);
      }
      aggregated.set(row.userId, entry);
    }

    const list = Array.from(aggregated.values()).map((item) => ({
      ...item,
      score: item.totalToman + item.totalUsd * usdRate,
    }));
    list.sort((a, b) => b.score - a.score);

    return list.slice(0, limit);
  }

  async userSummary(telegramId: number) {
    const user = await this.usersService.findByTelegramId(telegramId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const options = await this.listOptions();
    const totals = await this.getUserTotals(user.id);

    const recent = await this.donationTransactionsRepository.find({
      where: { userId: user.id, kind: 'donation' },
      order: { createdAt: 'DESC' },
      take: 5,
      relations: ['option'],
    });

    const latest = await this.donationTransactionsRepository.find({
      where: { kind: 'donation', status: 'completed' },
      order: { createdAt: 'DESC' },
      take: 5,
      relations: ['option', 'user'],
    });

    return {
      currencyPreference: user.donationCurrency || 'toman',
      totals,
      options,
      recent: recent.map((item) => this.serializeTransaction(item)),
      latest: latest.map((item) => this.serializeTransaction(item)),
    };
  }

  async stats() {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(todayStart.getDate() - 1);

    const sumByCurrency = async (currency: DonationCurrency) => {
      const base = this.donationTransactionsRepository
        .createQueryBuilder('donation')
        .select('COALESCE(SUM(donation.amount), 0)', 'sum')
        .where('donation.status = :status', { status: 'completed' })
        .andWhere('donation.currency = :currency', { currency })
        .andWhere('donation.kind = :kind', { kind: 'donation' });

      const totalRow = await base.getRawOne<{ sum: string }>();

      const todayRow = await base
        .clone()
        .andWhere('donation.createdAt >= :todayStart', { todayStart })
        .getRawOne<{ sum: string }>();

      const yesterdayRow = await base
        .clone()
        .andWhere('donation.createdAt >= :yesterdayStart', { yesterdayStart })
        .andWhere('donation.createdAt < :todayStart', { todayStart })
        .getRawOne<{ sum: string }>();

      const total = Number(totalRow?.sum ?? 0);
      const today = Number(todayRow?.sum ?? 0);
      const yesterday = Number(yesterdayRow?.sum ?? 0);
      const deltaPercent =
        yesterday === 0
          ? today > 0
            ? 100
            : 0
          : Math.round(((today - yesterday) / yesterday) * 100);

      return { total, today, yesterday, deltaPercent, currency };
    };

    const [toman, usd] = await Promise.all([sumByCurrency('toman'), sumByCurrency('usd')]);

    return { toman, usd };
  }

  private async getUserTotals(userId: number) {
    const rows = await this.donationTransactionsRepository
      .createQueryBuilder('donation')
      .select('SUM(donation.amount)', 'total')
      .addSelect('donation.currency', 'currency')
      .where('donation.userId = :userId', { userId })
      .andWhere('donation.status = :status', { status: 'completed' })
      .andWhere('donation.kind = :kind', { kind: 'donation' })
      .groupBy('donation.currency')
      .getRawMany<{ total: string; currency: DonationCurrency }>();

    const tomanRow = rows.find((r) => r.currency === 'toman');
    const usdRow = rows.find((r) => r.currency === 'usd');

    return {
      toman: tomanRow ? Number(tomanRow.total ?? 0) : 0,
      usd: usdRow ? Number(usdRow.total ?? 0) : 0,
    };
  }

  private async createZarinpalTransaction(params: {
    user: User;
    amount: number;
    title: string;
    kind: DonationKind;
    option?: DonationOption | null;
    metadata?: Record<string, unknown>;
  }) {
    const amountRial = this.toRialAmount(params.amount);
    const { authority, gatewayUrl } = await this.requestZarinpalPayment(
      amountRial,
      params.title,
      params.user,
    );
    const redirectUrl = await this.buildZarinpalRedirectUrl(authority);
    const transaction = this.donationTransactionsRepository.create({
      user: params.user,
      userId: params.user.id,
      option: params.option ?? null,
      optionId: params.option?.id ?? null,
      kind: params.kind,
      currency: 'toman',
      amount: params.amount,
      provider: 'zarinpal',
      status: 'pending',
      reference: authority,
      gatewayUrl: redirectUrl,
      metadata: {
        ...(params.metadata ?? {}),
        zarinpalGatewayUrl: gatewayUrl,
        zarinpalAmountRial: amountRial,
      },
    });
    await this.donationTransactionsRepository.save(transaction);
    return transaction;
  }

  private async createTetherTransaction(params: {
    user: User;
    amount: number;
    title: string;
    kind: DonationKind;
    option?: DonationOption | null;
    metadata?: Record<string, unknown>;
  }) {
    const { walletAddress, network } = await this.getTetherConfig();
    const transaction = this.donationTransactionsRepository.create({
      user: params.user,
      userId: params.user.id,
      option: params.option ?? null,
      optionId: params.option?.id ?? null,
      kind: params.kind,
      currency: 'usd',
      amount: params.amount,
      provider: 'tether',
      status: 'pending',
      metadata: {
        ...(params.metadata ?? {}),
        walletAddress,
        network,
      },
    });
    await this.donationTransactionsRepository.save(transaction);
    return transaction;
  }

  private async ensureDefaultOptions() {
    const count = await this.donationOptionsRepository.count();
    if (count > 0) return;

    const defaults: DonationOptionInput[] = [
      {
        title: { en: 'One coffee', fa: 'یک قهوه' },
        amountToman: 50000,
        amountUsd: 3,
        sortOrder: 0,
        active: true,
      },
      {
        title: { en: 'Moka treat', fa: 'تنقلات موکا' },
        amountToman: 90000,
        amountUsd: 5,
        sortOrder: 1,
        active: true,
      },
      {
        title: { en: 'Ice caramel macchiato', fa: 'آیس کارامل ماکیاتو' },
        amountToman: 150000,
        amountUsd: 8,
        sortOrder: 2,
        active: true,
      },
    ];
    const entities = defaults.map((opt, idx) =>
      this.donationOptionsRepository.create(this.normalizeOptionInput(opt, idx)),
    );
    await this.donationOptionsRepository.save(entities);
    this.logger.log('Seeded default donation options');
  }

  private normalizeOptionInput(option: DonationOptionInput, idx: number) {
    const title = this.normalizeTitle(option.title);
    if (!Object.keys(title).length) {
      throw new BadRequestException(`Title is required for option #${idx + 1}`);
    }
    return {
      id: option.id,
      title,
      amountToman: Number(option.amountToman ?? 0),
      amountUsd: Number(option.amountUsd ?? 0),
      sortOrder: option.sortOrder ?? idx,
      active: option.active ?? true,
    };
  }

  private normalizeTitle(
    title: DonationOptionInput['title'] | DonationOption['title'] | string | null | undefined,
  ): Record<string, string> {
    if (!title) return {};
    if (typeof title === 'string') {
      const trimmed = title.trim();
      return trimmed ? { fa: trimmed, en: trimmed, ar: trimmed } : {};
    }
    const normalized: Record<string, string> = {};
    for (const [lang, value] of Object.entries(title as Record<string, unknown>)) {
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (!trimmed) continue;
      normalized[lang] = trimmed;
    }
    return normalized;
  }

  private pickTitle(
    title: DonationOptionInput['title'] | DonationOption['title'] | string | null | undefined,
    preferredLang?: string | null,
  ): string {
    const normalized = this.normalizeTitle(title);
    if (preferredLang && normalized[preferredLang]) {
      return normalized[preferredLang];
    }
    if (preferredLang) {
      if (preferredLang.startsWith('fa')) {
        const alt = normalized.en ?? normalized.ar;
        if (alt) return alt;
      } else if (preferredLang.startsWith('ar')) {
        const alt = normalized.en ?? normalized.fa;
        if (alt) return alt;
      } else {
        const alt = normalized.fa ?? normalized.ar;
        if (alt) return alt;
      }
    }
    const values = Object.values(normalized);
    return values[0] ?? 'Donation';
  }

  private async getTetherConfig() {
    const settings = await this.settingsService.findAll();
    const walletAddress =
      settings.tetherWalletAddress ||
      this.configService.get<string>('TETHER_WALLET_ADDRESS') ||
      'USDT_WALLET_ADDRESS';
    const network =
      settings.tetherNetwork ||
      this.configService.get<string>('TETHER_NETWORK', 'TRON') ||
      'TRON';
    return {
      walletAddress,
      network,
    };
  }

  private serializeOption(option: DonationOption) {
    const title = this.normalizeTitle(option.title);
    return {
      id: option.id,
      title,
      titleText: this.pickTitle(title),
      amountToman: Number(option.amountToman ?? 0),
      amountUsd: Number(option.amountUsd ?? 0),
      sortOrder: option.sortOrder,
      active: option.active,
      updatedAt: option.updatedAt,
    };
  }

  private serializeTransaction(transaction: DonationTransaction) {
    const optionTitles =
      transaction.option?.title ??
      (transaction.metadata as Record<string, unknown> | null)?.optionTitles ??
      undefined;
    const optionTitle = transaction.option
      ? this.pickTitle(transaction.option.title, transaction.user?.languageCode)
      : typeof (transaction.metadata as Record<string, unknown> | null)?.optionTitle === 'string'
        ? (transaction.metadata as Record<string, string>).optionTitle
        : this.pickTitle(optionTitles, transaction.user?.languageCode);
    return {
      id: transaction.id,
      userId: transaction.userId,
      optionId: transaction.optionId ?? undefined,
      kind: transaction.kind,
      currency: transaction.currency,
      amount: Number(transaction.amount ?? 0),
      provider: transaction.provider,
      status: transaction.status,
      reference: transaction.reference ?? undefined,
      gatewayUrl: transaction.gatewayUrl ?? undefined,
      metadata: transaction.metadata ?? undefined,
      completedAt: transaction.completedAt ?? undefined,
      createdAt: transaction.createdAt,
      updatedAt: transaction.updatedAt,
      user: transaction.user
        ? {
            id: transaction.user.id,
            telegramId: transaction.user.telegramId,
            username: transaction.user.username ?? undefined,
            displayName: transaction.user.displayName ?? undefined,
            photoUrl: transaction.user.photoUrl ?? undefined,
          }
        : undefined,
      option: transaction.option
        ? {
            id: transaction.option.id,
            title: this.normalizeTitle(transaction.option.title),
            titleText: optionTitle,
          }
        : transaction.optionId
          ? {
              id: transaction.optionId,
              title: this.normalizeTitle(optionTitles),
              titleText: optionTitle,
            }
          : undefined,
    };
  }

  private async getZarinpalConfig() {
    const settings = await this.settingsService.findAll();
    const merchantId =
      settings.zarinpalMerchantId ||
      this.configService.get<string>('ZARINPAL_MERCHANT_ID') ||
      '';
    const baseUrl = this.configService.get<string>(
      'ZARINPAL_BASE_URL',
      'https://api.zarinpal.com/pg/v4',
    );
    const gatewayBase = this.configService.get<string>(
      'ZARINPAL_GATEWAY_URL',
      'https://www.zarinpal.com/pg/StartPay',
    );
    const defaultOrigin = (() => {
      const envCallback = this.configService.get<string>('ZARINPAL_CALLBACK_URL');
      if (envCallback) {
        const originMatch = envCallback.match(/^(https?:\/\/[^/]+)/i);
        return originMatch?.[1] ?? envCallback.replace(/\/api\/donations\/zarinpal\/callback.*$/i, '');
      }
      const backendUrl = this.configService.get<string>('BACKEND_URL', 'http://localhost:3000/api');
      return backendUrl.replace(/\/api\/?$/, '');
    })();
    const callbackOrigin =
      settings.zarinpalCallbackOrigin || defaultOrigin || 'http://localhost:3000';
    const normalizedOrigin = callbackOrigin.replace(/\/+$/, '');
    const callbackUrl = `${normalizedOrigin}/api/donations/zarinpal/callback`;
    return { merchantId, baseUrl, gatewayBase, callbackUrl, origin: normalizedOrigin };
  }

  private async requestZarinpalPayment(
    amountRial: number,
    title: string,
    user: User,
  ) {
    const { merchantId, baseUrl, gatewayBase, callbackUrl } = await this.getZarinpalConfig();

    if (!merchantId) {
      const fallbackAuthority = `demo_${Date.now()}`;
      this.logger.warn('ZARINPAL_MERCHANT_ID is not set; returning fallback URL');
      return {
        authority: fallbackAuthority,
        gatewayUrl: `${gatewayBase}/${fallbackAuthority}`,
      };
    }

    const merchantIdDebug =
      merchantId && merchantId.length >= 8
        ? `${merchantId.slice(0, 4)}…${merchantId.slice(-4)}`
        : merchantId || 'missing';
    this.logger.debug(
      `Zarinpal request init | amountRial=${amountRial} | title="${title}" | merchantId=${merchantIdDebug} | callback=${callbackUrl} | base=${baseUrl}`
    );
    try {
      const response = await axios.post(
        `${baseUrl}/payment/request.json`,
        {
          merchant_id: merchantId,
          amount: Math.round(amountRial),
          callback_url: callbackUrl,
          description: title || 'Donation',
          metadata: {
            email: undefined,
            mobile: undefined,
            telegramId: user.telegramId,
            username: user.username,
          },
        },
        { timeout: 15000 },
      );
      const authority = response.data?.data?.authority || response.data?.data?.Authority;
      const gatewayUrl = response.data?.data?.link ?? response.data?.data?.url ?? (authority ? `${gatewayBase}/${authority}` : undefined);
      if (!authority || !gatewayUrl) {
        throw new Error('Missing authority or gatewayUrl from Zarinpal');
      }
      return { authority, gatewayUrl };
    } catch (error) {
      const axiosError = error as {
        response?: { status?: number; data?: unknown };
        message?: string;
      };
      const message = axiosError?.message ?? 'Unknown error';
      const status = axiosError?.response?.status;
      const body = axiosError?.response?.data;
      const summary =
        typeof body === 'string'
          ? body
          : body
            ? JSON.stringify(body).slice(0, 500)
            : '';
      this.logger.warn(
        `Zarinpal request failed: ${message}${status ? ` (status ${status})` : ''}${
          summary ? ` | body=${summary}` : ''
        } | merchantId=${merchantId ? `set(len=${merchantId.length})` : 'missing'} | callback=${callbackUrl} | base=${baseUrl}`
      );
      const fallbackAuthority = `fallback_${Date.now()}`;
      return {
        authority: fallbackAuthority,
        gatewayUrl: `${gatewayBase}/${fallbackAuthority}`,
      };
    }
  }

  private async verifyZarinpalPayment(authority: string, amountRial: number) {
    const { merchantId, baseUrl } = await this.getZarinpalConfig();
    if (!merchantId) {
      return { ok: false, error: 'Merchant ID not configured' };
    }
    const merchantIdDebug =
      merchantId && merchantId.length >= 8
        ? `${merchantId.slice(0, 4)}…${merchantId.slice(-4)}`
        : merchantId || 'missing';
    this.logger.debug(
      `Zarinpal verify init | authority=${authority} | amountRial=${amountRial} | merchantId=${merchantIdDebug} | base=${baseUrl}`
    );
    try {
      const response = await axios.post(
        `${baseUrl}/payment/verify.json`,
        {
          merchant_id: merchantId,
          amount: Math.round(amountRial),
          authority,
        },
        { timeout: 15000 },
      );
      const code = response.data?.data?.code;
      if (code === 100 || code === 101) {
        return { ok: true, refId: response.data?.data?.ref_id };
      }
      return { ok: false, error: `Verification code ${code}` };
    } catch (error) {
      const axiosError = error as {
        response?: { status?: number; data?: unknown };
        message?: string;
      };
      const message = axiosError?.message ?? 'Unknown error';
      const status = axiosError?.response?.status;
      const body = axiosError?.response?.data;
      const summary =
        typeof body === 'string'
          ? body
          : body
            ? JSON.stringify(body).slice(0, 500)
            : '';
      this.logger.warn(
        `Zarinpal verify failed: ${message}${status ? ` (status ${status})` : ''}${
          summary ? ` | body=${summary}` : ''
        } | merchantId=${merchantId ? `set(len=${merchantId.length})` : 'missing'} | authority=${authority} | base=${baseUrl}`
      );
      return { ok: false, error: message };
    }
  }

  private normalizeTetherNetwork(network?: string | null): string | null {
    if (!network) return null;
    const normalized = network.trim().toUpperCase();
    if (!normalized) return null;
    const compact = normalized.replace(/[\s_-]/g, '');
    if (compact === 'TRC20' || compact === 'TRX') {
      return 'TRON';
    }
    if (compact === 'MATIC' || compact === 'POLYGON' || compact === 'POLYGONPOS') {
      return 'POLYGON';
    }
    return normalized;
  }

  private normalizeHexAddress(value?: string | null): string | null {
    if (!value) return null;
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return null;
    return trimmed.startsWith('0x') ? trimmed : `0x${trimmed}`;
  }

  private async verifyTetherTransaction(
    txHash: string,
    expectedAmount: number,
    walletAddress?: string,
    network?: string,
  ) {
    const expectedNetwork = this.normalizeTetherNetwork(network) ?? 'TRON';
    if (expectedNetwork === 'POLYGON') {
      return this.verifyPolygonTetherTransaction(
        txHash,
        expectedAmount,
        walletAddress,
        expectedNetwork,
      );
    }
    if (expectedNetwork !== 'TRON') {
      this.logger.warn(
        `Tether verification skipped: unsupported network ${expectedNetwork}`,
      );
      return {
        confirmed: false,
        failed: true,
        networkOk: false,
        expectedNetwork,
        error: `Unsupported tether network ${expectedNetwork}`,
      };
    }
    const tronEndpoint =
      this.configService.get<string>('TRONSCAN_URL') ??
      'https://apilist.tronscanapi.com/api/transaction-info';
    try {
      const response = await axios.get(tronEndpoint, {
        params: { hash: txHash },
        timeout: 12000,
      });
      const raw = response.data;
      const transfer =
        raw?.trc20TransferInfo ??
        raw?.tokenTransferInfo ??
        (Array.isArray(raw?.transfers) ? raw.transfers[0] : undefined);
      const amountRaw =
        transfer?.amount_str ??
        transfer?.amount ??
        (typeof raw?.amount === 'number' ? raw.amount : undefined);
      const amount = amountRaw ? Number(amountRaw) : 0;
      const normalizedAmount = amount > 0 && amount < 10_000 ? amount : amount / 1_000_000;
      const amountOk = normalizedAmount >= expectedAmount * 0.9;
      const toAddress = (transfer?.to_address || transfer?.toAddress || '').toString().toLowerCase();
      const walletOk = walletAddress
        ? toAddress === walletAddress.toString().toLowerCase()
        : true;
      const confirmed =
        (raw?.confirmed === true || raw?.contractRet === 'SUCCESS' || raw?.contractResult === 'SUCCESS') &&
        amountOk &&
        walletOk;
      return {
        confirmed,
        failed: !confirmed && Boolean(raw?.contractRet && raw.contractRet !== 'SUCCESS'),
        amountObserved: normalizedAmount,
        walletOk,
        networkOk: true,
        expectedNetwork,
        network: expectedNetwork,
        raw: transfer ?? raw,
      };
    } catch (error) {
      const message = (error as Error)?.message ?? 'Unable to verify tether transaction';
      this.logger.debug(`Tether verification failed: ${message}`);
      return { confirmed: false, failed: false, error: message };
    }
  }

  private async verifyPolygonTetherTransaction(
    txHash: string,
    expectedAmount: number,
    walletAddress?: string,
    expectedNetwork = 'POLYGON',
  ) {
    const rpcUrl =
      this.configService.get<string>('POLYGON_RPC_URL') ??
      'https://polygon-rpc.com';
    const contract =
      this.configService.get<string>('POLYGON_USDT_CONTRACT') ??
      '0xc2132d05d31c914a87c6611c10748aeb04b58e8f';
    const contractAddress = this.normalizeHexAddress(contract);
    if (!contractAddress) {
      return {
        confirmed: false,
        failed: true,
        networkOk: true,
        expectedNetwork,
        error: 'Polygon USDT contract is not configured',
      };
    }

    try {
      const response = await axios.post(
        rpcUrl,
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_getTransactionReceipt',
          params: [txHash],
        },
        { timeout: 12000 },
      );
      if (response.data?.error) {
        throw new Error(
          response.data?.error?.message ?? 'Polygon RPC returned an error',
        );
      }
      const receipt = response.data?.result as
        | {
            status?: string | number;
            logs?: Array<{
              address?: string;
              topics?: string[];
              data?: string;
            }>;
          }
        | null
        | undefined;
      if (!receipt) {
        return {
          confirmed: false,
          failed: false,
          networkOk: true,
          expectedNetwork,
          network: expectedNetwork,
          error: 'Transaction receipt not found',
        };
      }

      const status = receipt.status;
      const statusOk = status === '0x1' || status === 1 || status === '1';
      const statusFailed = status === '0x0' || status === 0 || status === '0';
      const logs = Array.isArray(receipt.logs) ? receipt.logs : [];
      const transferTopic =
        '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
      const walletNormalized = this.normalizeHexAddress(walletAddress);
      const transferLogs = logs
        .filter(
          (log) =>
            this.normalizeHexAddress(log.address) === contractAddress &&
            log.topics?.[0]?.toLowerCase() === transferTopic,
        )
        .map((log) => ({
          log,
          toAddress: log.topics?.[2]
            ? this.normalizeHexAddress(`0x${log.topics[2].slice(-40)}`)
            : null,
        }));
      const matchedLog =
        transferLogs.find((entry) =>
          walletNormalized ? entry.toAddress === walletNormalized : true,
        ) ?? transferLogs[0];
      if (!matchedLog) {
        return {
          confirmed: false,
          failed: statusFailed,
          amountObserved: 0,
          walletOk: walletAddress ? false : true,
          networkOk: true,
          expectedNetwork,
          network: expectedNetwork,
          raw: receipt,
          error: 'USDT transfer log not found',
        };
      }

      const transferLog = matchedLog.log;
      const toAddress = matchedLog.toAddress;
      const walletOk = walletNormalized ? toAddress === walletNormalized : true;

      const amountRaw =
        transferLog.data && transferLog.data !== '0x'
          ? BigInt(transferLog.data)
          : 0n;
      const expectedBase = BigInt(Math.round(expectedAmount * 1_000_000));
      const amountOk =
        expectedBase > 0n ? amountRaw * 10n >= expectedBase * 9n : true;
      const amountObserved =
        amountRaw <= BigInt(Number.MAX_SAFE_INTEGER)
          ? Number(amountRaw) / 1_000_000
          : Number(amountRaw / 1_000_000n);

      const confirmed = statusOk && amountOk && walletOk;
      return {
        confirmed,
        failed: statusFailed,
        amountObserved,
        walletOk,
        networkOk: true,
        expectedNetwork,
        network: expectedNetwork,
        raw: transferLog,
      };
    } catch (error) {
      const message =
        (error as Error)?.message ?? 'Unable to verify polygon transaction';
      this.logger.debug(`Polygon verification failed: ${message}`);
      return { confirmed: false, failed: false, error: message };
    }
  }

  private async pollPendingTether() {
    if (this.pollRunning) return;
    this.pollRunning = true;
    try {
      const pending = await this.donationTransactionsRepository.find({
        where: { provider: 'tether', status: 'pending' },
        relations: ['user', 'option'],
        order: { createdAt: 'ASC' },
      });
      if (!pending.length) {
        return;
      }
      const now = Date.now();
      const timeoutMs = this.tetherPendingTimeoutMinutes * 60 * 1000;
      const cutoffMs = now - timeoutMs;

      const expired = pending.filter(
        (transaction) => transaction.createdAt.getTime() < cutoffMs,
      );
      if (expired.length) {
        await this.expirePendingTether(expired);
      }

      const active = pending.filter(
        (transaction) => transaction.createdAt.getTime() >= cutoffMs,
      );
      if (!active.length) {
        return;
      }

      for (const transaction of active) {
        const hash = transaction.reference?.trim();
        if (!hash) continue;
        await this.verifyAndApplyTether(transaction, hash);
      }

      const withoutReference = active.filter(
        (transaction) => !transaction.reference,
      );
      if (!withoutReference.length) {
        return;
      }

      await this.matchPendingTetherTransfers(withoutReference, cutoffMs);
    } catch (error) {
      this.logger.debug(
        `Tether polling failed: ${(error as Error).message}`,
      );
    } finally {
      this.pollRunning = false;
    }
  }

  private async expirePendingTether(transactions: DonationTransaction[]) {
    for (const transaction of transactions) {
      if (transaction.status !== 'pending') continue;
      transaction.status = 'failed';
      transaction.metadata = {
        ...(transaction.metadata ?? {}),
        timeout: true,
        timeoutMinutes: this.tetherPendingTimeoutMinutes,
      };
      await this.donationTransactionsRepository.save(transaction);
      await this.notifyDonationTimeout(transaction);
    }
  }

  private async matchPendingTetherTransfers(
    transactions: DonationTransaction[],
    cutoffMs: number,
  ) {
    const defaultConfig = await this.getTetherConfig();
    const grouped = new Map<
      string,
      { network: string; wallet: string; donations: DonationTransaction[] }
    >();
    for (const transaction of transactions) {
      const metadata = transaction.metadata as Record<string, unknown> | null;
      const wallet =
        (metadata?.walletAddress as string | undefined) ??
        defaultConfig.walletAddress;
      const network =
        (metadata?.network as string | undefined) ?? defaultConfig.network;
      if (!wallet) continue;
      const normalizedNetwork = this.normalizeTetherNetwork(network) ?? 'TRON';
      const key = `${normalizedNetwork}:${wallet}`;
      const entry =
        grouped.get(key) ?? {
          network: normalizedNetwork,
          wallet,
          donations: [],
        };
      entry.donations.push(transaction);
      grouped.set(key, entry);
    }

    if (!grouped.size) {
      return;
    }

    const bufferMs = 5 * 60 * 1000;
    const sinceMs = cutoffMs - bufferMs;
    const matchSkewMs = 2 * 60 * 1000;

    for (const group of grouped.values()) {
      const transfers = await this.fetchTetherTransfers(
        group.network,
        group.wallet,
        sinceMs,
      );
      if (!transfers.length) continue;

      const sortedTransfers = transfers
        .filter((transfer) => Boolean(transfer.hash))
        .sort(
          (a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0),
        );
      const candidateHashes = Array.from(
        new Set(sortedTransfers.map((transfer) => transfer.hash)),
      );
      const used = await this.findUsedTetherReferences(candidateHashes);

      const donationsSorted = [...group.donations].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
      );

      for (const transaction of donationsSorted) {
        const expectedAmount = Number(transaction.amount ?? 0);
        if (!expectedAmount) continue;
        const minTimestamp = transaction.createdAt.getTime() - matchSkewMs;
        const match = sortedTransfers.find((transfer) => {
          if (used.has(transfer.hash)) return false;
          if (
            typeof transfer.timestamp === 'number' &&
            transfer.timestamp < minTimestamp
          ) {
            return false;
          }
          return transfer.amount >= expectedAmount * 0.9;
        });
        if (!match) continue;
        await this.verifyAndApplyTether(transaction, match.hash, group.network);
        used.add(match.hash);
      }
    }
  }

  private async verifyAndApplyTether(
    transaction: DonationTransaction,
    txHash: string,
    overrideNetwork?: string,
  ) {
    const metadata = transaction.metadata as Record<string, unknown> | null;
    const walletAddress = metadata?.walletAddress as string | undefined;
    const network =
      overrideNetwork ??
      (metadata?.network as string | undefined) ??
      undefined;
    const verification = await this.verifyTetherTransaction(
      txHash,
      Number(transaction.amount),
      walletAddress,
      network,
    );
    transaction.reference = txHash;
    transaction.metadata = {
      ...(transaction.metadata ?? {}),
      txHash,
      network: network ?? metadata?.network,
      verification,
    };

    if (verification.confirmed) {
      transaction.status = 'completed';
      transaction.completedAt = new Date();
      await this.donationTransactionsRepository.save(transaction);
      await this.handleCompletedTransaction(transaction);
      return;
    }
    if (verification.failed) {
      transaction.status = 'failed';
      await this.donationTransactionsRepository.save(transaction);
      return;
    }

    await this.donationTransactionsRepository.save(transaction);
  }

  private async findUsedTetherReferences(
    hashes: string[],
  ): Promise<Set<string>> {
    if (!hashes.length) {
      return new Set();
    }
    const existing = await this.donationTransactionsRepository.find({
      select: ['reference'],
      where: { provider: 'tether', reference: In(hashes) },
    });
    const used = new Set<string>();
    existing.forEach((item) => {
      if (item.reference) {
        used.add(item.reference);
      }
    });
    return used;
  }

  private async fetchTetherTransfers(
    network: string,
    wallet: string,
    sinceMs: number,
  ): Promise<TetherTransferCandidate[]> {
    if (network === 'POLYGON') {
      return this.fetchPolygonTransfers(wallet, sinceMs);
    }
    return this.fetchTronTransfers(wallet, sinceMs);
  }

  private async fetchTronTransfers(
    wallet: string,
    sinceMs: number,
  ): Promise<TetherTransferCandidate[]> {
    const endpoint =
      this.configService.get<string>('TRONSCAN_TRANSFERS_URL') ??
      'https://apilist.tronscanapi.com/api/token_trc20/transfers';
    const contract =
      this.configService.get<string>('TRON_USDT_CONTRACT') ??
      'TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj';
    try {
      const response = await axios.get(endpoint, {
        params: {
          relatedAddress: wallet,
          contract_address: contract,
          limit: 50,
          start: 0,
          sort: '-timestamp',
        },
        timeout: 12000,
      });
      const normalizedWallet = wallet.toLowerCase();
      const rows =
        response.data?.data ??
        response.data?.token_transfers ??
        response.data?.transfers ??
        [];
      if (!Array.isArray(rows)) {
        return [];
      }
      return rows
        .map((entry) => this.normalizeTronTransfer(entry))
        .filter(
          (entry): entry is TetherTransferCandidate =>
            Boolean(entry?.hash) &&
            Boolean(entry?.toAddress) &&
            entry.toAddress === normalizedWallet &&
            (entry.timestamp ? entry.timestamp >= sinceMs : true),
        );
    } catch (error) {
      this.logger.debug(
        `Tron transfer fetch failed: ${(error as Error).message}`,
      );
      return [];
    }
  }

  private normalizeTronTransfer(
    entry: Record<string, unknown>,
  ): TetherTransferCandidate | null {
    const hash =
      (entry.transaction_id as string | undefined) ??
      (entry.transaction_hash as string | undefined) ??
      (entry.hash as string | undefined) ??
      (entry.txID as string | undefined);
    if (!hash) return null;
    const toAddress =
      (entry.to_address as string | undefined) ??
      (entry.toAddress as string | undefined) ??
      (entry.to as string | undefined) ??
      (entry.recipient as string | undefined);
    const timestampRaw =
      (entry.block_ts as number | string | undefined) ??
      (entry.timestamp as number | string | undefined) ??
      (entry.block_timestamp as number | string | undefined) ??
      (entry.blockTimeStamp as number | string | undefined);
    const timestamp = this.normalizeTimestamp(timestampRaw);
    const amount = this.parseTronTransferAmount(entry);
    return {
      hash,
      amount,
      toAddress: toAddress?.toString().toLowerCase() ?? null,
      timestamp,
      raw: entry,
    };
  }

  private parseTronTransferAmount(entry: Record<string, unknown>): number {
    const tokenInfo = entry.token_info as
      | { decimals?: string | number }
      | undefined;
    const decimalsRaw =
      tokenInfo?.decimals ??
      (entry.decimals as string | number | undefined);
    const decimals = Number(decimalsRaw ?? 6);
    const raw =
      (entry.amount_str as string | number | undefined) ??
      (entry.amount as string | number | undefined) ??
      (entry.quant as string | number | undefined) ??
      (entry.quantity as string | number | undefined) ??
      (entry.value as string | number | undefined);
    if (raw === undefined || raw === null) {
      return 0;
    }
    if (typeof raw === 'number') {
      if (raw > 0 && raw < 10_000) {
        return raw;
      }
      const divisor = Math.pow(10, Number.isFinite(decimals) ? decimals : 6);
      return divisor ? raw / divisor : raw;
    }
    const rawString = raw.toString();
    if (rawString.includes('.')) {
      const parsed = Number(rawString);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    try {
      const rawBigint = BigInt(rawString);
      const divisor = BigInt(10) ** BigInt(Number.isFinite(decimals) ? decimals : 6);
      const amount =
        divisor > 0n
          ? Number(rawBigint) / Number(divisor)
          : Number(rawBigint);
      return Number.isFinite(amount) ? amount : 0;
    } catch {
      return 0;
    }
  }

  private async fetchPolygonTransfers(
    wallet: string,
    sinceMs: number,
  ): Promise<TetherTransferCandidate[]> {
    const rpcUrl =
      this.configService.get<string>('POLYGON_RPC_URL') ??
      'https://polygon-rpc.com';
    const contract =
      this.configService.get<string>('POLYGON_USDT_CONTRACT') ??
      '0xc2132d05d31c914a87c6611c10748aeb04b58e8f';
    const contractAddress = this.normalizeHexAddress(contract);
    const toTopic = this.formatHexTopic(wallet);
    if (!contractAddress || !toTopic) {
      return [];
    }

    try {
      const latestBlockHex = await this.polygonRpc<string>(rpcUrl, 'eth_blockNumber', []);
      const latestBlock = parseInt(latestBlockHex ?? '0x0', 16);
      const lookbackMs = Math.max(0, Date.now() - sinceMs);
      const avgBlockMs = 2000;
      const blocksBack = Math.ceil(lookbackMs / avgBlockMs);
      const bufferBlocks = 200;
      const blockRange =
        Number.isFinite(blocksBack) ? blocksBack + bufferBlocks : bufferBlocks;
      const maxRange = Math.max(
        0,
        parseInt(
          this.configService.get<string>(
            'TETHER_POLYGON_MAX_BLOCK_RANGE',
            '100',
          ),
          10,
        ),
      );
      const cappedRange =
        maxRange > 0 ? Math.min(blockRange, maxRange) : Math.min(blockRange, 100);
      const fromBlock = Math.max(
        0,
        latestBlock - cappedRange,
      );

      this.logger.debug(
        `Fetching Polygon logs: fromBlock=${fromBlock}, toBlock=${latestBlock}, range=${cappedRange}, wallet=${wallet}`,
      );

      let logs: Array<Record<string, unknown>>;
      try {
        logs = await this.polygonRpc<Array<Record<string, unknown>>>(
          rpcUrl,
          'eth_getLogs',
          [
            {
              fromBlock: this.toHex(fromBlock),
              toBlock: latestBlockHex,
              address: contractAddress,
              topics: [
                '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
                null,
                toTopic,
              ],
            },
          ],
        );
      } catch (error) {
        const msg = (error as Error).message;
        if (msg.includes('Block range is too large')) {
          this.logger.warn(
            `Polygon RPC rejected range ${cappedRange}. Try setting TETHER_POLYGON_MAX_BLOCK_RANGE to a smaller value (e.g. 50).`,
          );
        }
        throw error;
      }
      if (!Array.isArray(logs) || logs.length === 0) {
        return [];
      }

      const blockTimestamps = new Map<string, number>();
      for (const log of logs) {
        const blockNumberHex = log.blockNumber as string | undefined;
        if (!blockNumberHex || blockTimestamps.has(blockNumberHex)) {
          continue;
        }
        const block = await this.polygonRpc<{ timestamp?: string } | null>(
          rpcUrl,
          'eth_getBlockByNumber',
          [blockNumberHex, false],
        );
        const timestampMs = this.normalizeHexTimestamp(block?.timestamp ?? null);
        if (timestampMs) {
          blockTimestamps.set(blockNumberHex, timestampMs);
        }
      }

      return logs
        .map((log): TetherTransferCandidate | null => {
          const hash = log.transactionHash as string | undefined;
          if (!hash) return null;
          const data = log.data as string | undefined;
          const amountRaw = data && data !== '0x' ? BigInt(data) : 0n;
          const amountObserved =
            amountRaw <= BigInt(Number.MAX_SAFE_INTEGER)
              ? Number(amountRaw) / 1_000_000
              : Number(amountRaw / 1_000_000n);
          const timestamp = blockTimestamps.get(
            (log.blockNumber as string | undefined) ?? '',
          );
          const candidate: TetherTransferCandidate = {
            hash,
            amount: Number.isFinite(amountObserved) ? amountObserved : 0,
            toAddress: wallet.toLowerCase(),
            timestamp: timestamp ?? null,
            raw: log,
          };
          return candidate;
        })
        .filter(
          (entry): entry is TetherTransferCandidate =>
            Boolean(entry?.hash) &&
            (entry.timestamp ? entry.timestamp >= sinceMs : true),
        );
    } catch (error) {
      this.logger.debug(
        `Polygon transfer fetch failed: ${(error as Error).message}`,
      );
      return [];
    }
  }

  private async polygonRpc<T>(
    rpcUrl: string,
    method: string,
    params: unknown[],
  ): Promise<T> {
    const response = await axios.post(
      rpcUrl,
      {
        jsonrpc: '2.0',
        id: 1,
        method,
        params,
      },
      { timeout: 12000 },
    );
    if (response.data?.error) {
      const message =
        response.data?.error?.message ?? 'Polygon RPC error';
      throw new Error(message);
    }
    return response.data?.result as T;
  }

  private normalizeTimestamp(raw?: number | string | null): number | null {
    if (raw === undefined || raw === null) return null;
    const parsed = typeof raw === 'string' ? Number(raw) : raw;
    if (!Number.isFinite(parsed)) return null;
    return parsed < 1_000_000_000_000 ? parsed * 1000 : parsed;
  }

  private normalizeHexTimestamp(raw?: string | null): number | null {
    if (!raw) return null;
    const parsed = parseInt(raw, 16);
    if (!Number.isFinite(parsed)) return null;
    return parsed * 1000;
  }

  private formatHexTopic(address: string): string | null {
    const normalized = this.normalizeHexAddress(address);
    if (!normalized) return null;
    return `0x${normalized.slice(2).padStart(64, '0')}`;
  }

  private toHex(value: number): string {
    return `0x${Math.max(0, Math.floor(value)).toString(16)}`;
  }

  private async handleCompletedTransaction(transaction: DonationTransaction) {
    const hydrated = transaction.user
      ? transaction
      : await this.donationTransactionsRepository.findOne({
          where: { id: transaction.id },
          relations: ['user'],
        });
    if (!hydrated?.user) {
      return;
    }

    await this.notifyDonationConfirmed(hydrated);
    await this.notifyDonationConfirmedToAdmins(hydrated);
  }

  private async notifyDonationConfirmed(transaction: DonationTransaction) {
    if (!transaction.user) return;
    const lang = transaction.user.languageCode === 'fa' ? 'fa' : 'en';
    const amountLabel =
      transaction.currency === 'toman'
        ? this.formatTomanAmount(Number(transaction.amount ?? 0), lang)
        : this.formatUsdAmount(Number(transaction.amount ?? 0));
    const text =
      lang === 'fa'
        ? `ممنون قهوه رسید ☕️😍\nپرداخت ${amountLabel} اوکی شد ✅\nحمایتت کلی بهمون انرژی داد 🚀✨`
        : `Thanks! We confirmed your donation of ${amountLabel}.`;
    try {
      await this.outboundMessagesService.enqueueUserMessage(
        transaction.user,
        { text },
      );
    } catch (error) {
      this.logger.warn(
        `Failed to enqueue donation thanks: ${(error as Error).message}`,
      );
    }
  }

  private async notifyDonationConfirmedToAdmins(transaction: DonationTransaction) {
    if (!transaction.user) return;
    try {
      const chatIds = this.adminNotificationChatIds;
      if (!chatIds.length) return;

      const metadata = transaction.metadata as Record<string, unknown> | null;
      const optionTitleSource =
        transaction.option?.title ??
        metadata?.optionTitles ??
        metadata?.optionTitle;
      const optionTitle = this.pickTitle(
        optionTitleSource as DonationOptionInput['title'] | string | null | undefined,
        'fa',
      );
      const amountLabel =
        transaction.currency === 'toman'
          ? this.formatTomanAmount(Number(transaction.amount ?? 0), 'fa')
          : this.formatUsdAmount(Number(transaction.amount ?? 0));
      const providerLabel =
        transaction.provider === 'zarinpal' ? 'زرین‌پال' : 'تتر';
      const referenceLabel = transaction.reference
        ? this.escapeHtml(transaction.reference)
        : '—';
      const completedAtLabel = this.escapeHtml(
        this.formatDonationDate(transaction.completedAt ?? transaction.updatedAt ?? transaction.createdAt),
      );
      const userLabel = this.formatUserLabel(transaction.user);
      const link = this.buildAdminDonationLink(transaction.id);
      const lines = [
        '<b>🎉 یه حمایت مالی موفق ثبت شد! 🚀</b>',
        `شناسه تراکنش: #${transaction.id}`,
        `کاربر: ${userLabel}`,
        `مبلغ: ${this.escapeHtml(amountLabel)}`,
        `درگاه: ${providerLabel}`,
        `وضعیت: تکمیل‌شده ✅`,
        optionTitle ? `گزینه حمایت: ${this.escapeHtml(optionTitle)}` : '',
        `مرجع پرداخت: ${referenceLabel}`,
        `زمان تایید: ${completedAtLabel}`,
        'دمش گرم! ☕️✨',
      ].filter(Boolean);

      await this.outboundMessagesService.enqueueAdminGroupNotifications(chatIds, {
        text: lines.join('\n'),
        parseMode: 'HTML',
        inlineKeyboard: link
          ? [[{ text: 'مشاهده جزئیات حمایت', url: link }]]
          : undefined,
      });
    } catch (error) {
      this.logger.warn(
        `Failed to notify admin groups for donation ${transaction.id}: ${
          (error as Error).message
        }`,
      );
    }
  }

  private async notifyDonationTimeout(transaction: DonationTransaction) {
    if (!transaction.user) return;
    const minutes = this.tetherPendingTimeoutMinutes;
    const lang = transaction.user.languageCode === 'fa' ? 'fa' : 'en';
    const text =
      lang === 'fa'
        ? `مهلت پرداخت (${minutes} دقیقه) به پایان رسید و تراکنشی پیدا نشد. اگر پرداخت کرده‌اید لطفاً با پشتیبانی تماس بگیرید.`
        : `We could not confirm your payment within ${minutes} minutes. If you already paid, please contact support.`;
    try {
      await this.outboundMessagesService.enqueueUserMessage(
        transaction.user,
        { text },
      );
    } catch (error) {
      this.logger.warn(
        `Failed to enqueue donation timeout: ${(error as Error).message}`,
      );
    }
  }

  renderZarinpalResultPage(result: {
    transaction: DonationTransaction;
    success: boolean;
    error?: string;
  }) {
    const transaction = result.transaction;
    const normalizedLang = transaction.user?.languageCode?.toLowerCase().trim();
    const lang =
      normalizedLang?.startsWith('fa')
        ? 'fa'
        : normalizedLang?.startsWith('en') || normalizedLang?.startsWith('ar')
          ? 'en'
          : 'fa';
    const dir = lang === 'fa' ? 'rtl' : 'ltr';
    const isSuccess = Boolean(result.success);
    const amount = Number(transaction.amount ?? 0);
    const currencyLabel =
      transaction.currency === 'toman'
        ? lang === 'fa'
          ? 'تومان'
          : 'Toman'
        : lang === 'fa'
          ? 'USDT'
          : 'USDT';
    const title =
      lang === 'fa'
        ? isSuccess
          ? 'پرداخت موفق'
          : 'پرداخت ناموفق'
        : isSuccess
          ? 'Payment confirmed'
          : 'Payment failed';
    const subtitle =
      lang === 'fa'
        ? isSuccess
          ? 'ممنون از حمایت شما ❤️'
          : 'پرداخت شما تأیید نشد.'
        : isSuccess
          ? 'Thanks for your support ❤️'
          : 'We could not confirm your payment.';
    const errorMessage =
      isSuccess || !result.error
        ? ''
        : lang === 'fa'
          ? `خطا: ${result.error}`
          : `Error: ${result.error}`;
    const amountLabel =
      amount && Number.isFinite(amount)
        ? `${amount.toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US')} ${currencyLabel}`
        : currencyLabel;

    const escape = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const details = `<li>${escape(
      lang === 'fa' ? `مبلغ پرداخت: ${amountLabel}` : `Paid amount: ${amountLabel}`,
    )}</li>`;

    const closeLabel = lang === 'fa' ? 'بازگشت به ربات' : 'Return to bot';
    const footerHint =
      lang === 'fa'
        ? 'می‌توانید این صفحه را ببندید.'
        : 'You can safely close this page.';
    const fontFaceCss = this.getVazirmatnFontFaceCss();
    const botUsername = (
      this.configService.get<string>('TELEGRAM_BOT_USERNAME', '') ?? ''
    )
      .trim()
      .replace(/^@/, '');
    const botLink = botUsername ? `https://t.me/${botUsername}` : '';
    const closeButton = botLink
      ? `<a href="${escape(botLink)}" class="inline-flex items-center gap-2 rounded-full bg-cyan-500/20 px-4 py-2 text-sm text-cyan-200 transition hover:bg-cyan-500/30">${escape(
          closeLabel,
        )}</a>`
      : `<div class="inline-flex items-center gap-2 rounded-full bg-cyan-500/20 px-4 py-2 text-sm text-cyan-200">${escape(
          closeLabel,
        )}</div>`;

    return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(title)}</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
      ${fontFaceCss}
      body {
        font-family: 'Vazirmatn', 'Noto Sans Arabic', system-ui, -apple-system, sans-serif;
      }
      @keyframes float {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-8px); }
      }
    </style>
  </head>
  <body class="min-h-screen bg-slate-950 text-slate-100">
    <div class="relative overflow-hidden min-h-screen">
      <div class="absolute -top-24 -right-16 h-72 w-72 rounded-full bg-cyan-500/30 blur-3xl"></div>
      <div class="absolute -bottom-24 -left-12 h-80 w-80 rounded-full bg-emerald-400/20 blur-3xl"></div>
      <div class="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950"></div>
      <div class="relative flex min-h-screen items-center justify-center px-6 py-12">
        <div class="w-full max-w-xl rounded-3xl border border-white/10 bg-white/5 p-8 shadow-2xl backdrop-blur">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm uppercase tracking-widest text-cyan-300/90">${escape(
                lang === 'fa' ? 'ایجنت هوشمند' : 'AI Agent',
              )}</p>
              <h1 class="mt-2 text-3xl font-bold">${escape(title)}</h1>
            </div>
            <div class="h-14 w-14 rounded-2xl ${
              isSuccess ? 'bg-emerald-400/20 text-emerald-300' : 'bg-rose-400/20 text-rose-300'
            } grid place-items-center text-2xl animate-[float_4s_ease-in-out_infinite]">
              ${isSuccess ? '✓' : '✕'}
            </div>
          </div>
          <p class="mt-4 text-lg text-slate-200/90">${escape(subtitle)}</p>
          <div class="mt-6 rounded-2xl border border-white/10 bg-slate-900/40 p-5">
            <ul class="space-y-2 text-sm text-slate-200/90">${details}</ul>
            ${
              errorMessage
                ? `<p class="mt-4 text-sm text-rose-300">${escape(errorMessage)}</p>`
                : ''
            }
          </div>
          <div class="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div class="text-sm text-slate-400">${escape(footerHint)}</div>
            ${closeButton}
          </div>
        </div>
      </div>
    </div>
  </body>
</html>`;
  }

  renderZarinpalRedirectPage(params: {
    transaction: DonationTransaction;
    gatewayUrl?: string | null;
  }) {
    const { transaction, gatewayUrl } = params;
    const normalizedLang = transaction.user?.languageCode?.toLowerCase().trim();
    const lang =
      normalizedLang?.startsWith('fa')
        ? 'fa'
        : normalizedLang?.startsWith('en') || normalizedLang?.startsWith('ar')
          ? 'en'
          : 'fa';
    const dir = lang === 'fa' ? 'rtl' : 'ltr';
    const title =
      lang === 'fa' ? 'در حال انتقال به درگاه پرداخت' : 'Redirecting to payment gateway';
    const subtitle =
      lang === 'fa'
        ? 'چند لحظه صبر کنید؛ در حال انتقال شما به درگاه پرداخت هستیم.'
        : 'Please wait a moment while we redirect you to the payment gateway.';
    const amount = Number(transaction.amount ?? 0);
    const amountLabel =
      transaction.currency === 'usd'
        ? this.formatUsdAmount(amount)
        : this.formatTomanAmount(amount, lang);
    const kindLabel = lang === 'fa' ? 'حمایت' : 'Donation';
    const detailLine =
      lang === 'fa'
        ? `مبلغ: ${amountLabel}`
        : `Amount: ${amountLabel}`;
    const notice =
      lang === 'fa'
        ? 'اگر به صورت خودکار منتقل نشدید، روی دکمه زیر بزنید.'
        : 'If you are not redirected automatically, use the button below.';
    const errorMessage =
      gatewayUrl
        ? ''
        : lang === 'fa'
          ? 'آدرس درگاه پرداخت پیدا نشد.'
          : 'Payment gateway link is missing.';
    const buttonLabel = lang === 'fa' ? 'ادامه پرداخت' : 'Continue to payment';
    const footerHint =
      lang === 'fa' ? 'می‌توانید این صفحه را ببندید.' : 'You can close this page.';
    const countdownLabel = lang === 'fa' ? 'انتقال تا' : 'Redirecting in';
    const secondsLabel = lang === 'fa' ? 'ثانیه' : 'seconds';
    const countdownSeconds = 3;
    const fontFaceCss = this.getVazirmatnFontFaceCss();
    const escape = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const gatewayUrlEscaped = gatewayUrl ? escape(gatewayUrl) : '';

    return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(title)}</title>
    <script src="https://cdn.tailwindcss.com"></script>
    ${
      gatewayUrl
        ? `<meta http-equiv="refresh" content="${countdownSeconds};url=${gatewayUrlEscaped}">`
        : ''
    }
    <style>
      ${fontFaceCss}
      body {
        font-family: 'Vazirmatn', 'Noto Sans Arabic', system-ui, -apple-system, sans-serif;
      }
      @keyframes float {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-8px); }
      }
      @keyframes spin {
        to { transform: rotate(360deg); }
      }
    </style>
  </head>
  <body class="min-h-screen bg-slate-950 text-slate-100">
    <div class="relative overflow-hidden min-h-screen">
      <div class="absolute -top-24 -right-16 h-72 w-72 rounded-full bg-cyan-500/30 blur-3xl"></div>
      <div class="absolute -bottom-24 -left-12 h-80 w-80 rounded-full bg-emerald-400/20 blur-3xl"></div>
      <div class="absolute inset-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950"></div>
      <div class="relative flex min-h-screen items-center justify-center px-6 py-12">
        <div class="w-full max-w-xl rounded-3xl border border-white/10 bg-white/5 p-8 shadow-2xl backdrop-blur">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm uppercase tracking-widest text-cyan-300/90">${escape(
                lang === 'fa' ? 'ایجنت هوشمند' : 'AI Agent',
              )}</p>
              <h1 class="mt-2 text-3xl font-bold">${escape(title)}</h1>
              <p class="mt-2 text-base text-slate-200/90">${escape(subtitle)}</p>
            </div>
            <div class="h-14 w-14 rounded-2xl bg-cyan-500/20 text-cyan-200 grid place-items-center text-2xl animate-[float_4s_ease-in-out_infinite]">
              ➜
            </div>
          </div>
          <div class="mt-6 rounded-2xl border border-white/10 bg-slate-900/40 p-5">
            <p class="text-sm text-slate-200/90">${escape(kindLabel)}</p>
            <p class="mt-2 text-base font-semibold text-slate-100">${escape(detailLine)}</p>
            ${
              errorMessage
                ? `<p class="mt-4 text-sm text-rose-300">${escape(errorMessage)}</p>`
                : `<div class="mt-4 flex items-center gap-3 text-sm text-slate-200/90">
                    <span class="inline-flex h-4 w-4 rounded-full border-2 border-cyan-300/60 border-t-transparent" style="animation: spin 1s linear infinite"></span>
                    <span>${escape(notice)}</span>
                  </div>`
            }
          </div>
          <div class="mt-6 flex items-center justify-between text-sm text-slate-400">
            ${
              gatewayUrl
                ? `<span>${escape(countdownLabel)} <span id="countdown">${countdownSeconds}</span> ${escape(
                    secondsLabel,
                  )}</span>`
                : '<span></span>'
            }
            <span>${escape(footerHint)}</span>
          </div>
          <div class="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            ${
              gatewayUrl
                ? `<a href="${gatewayUrlEscaped}" class="inline-flex items-center justify-center gap-2 rounded-full bg-cyan-500/20 px-4 py-2 text-sm text-cyan-200 transition hover:bg-cyan-500/30">${escape(
                    buttonLabel,
                  )}</a>`
                : `<div class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-800/50 px-4 py-2 text-sm text-slate-400">${escape(
                    buttonLabel,
                  )}</div>`
            }
          </div>
        </div>
      </div>
    </div>
    ${
      gatewayUrl
        ? `<script>
      (function () {
        var remaining = ${countdownSeconds};
        var countdown = document.getElementById('countdown');
        var targetUrl = ${JSON.stringify(gatewayUrl)};
        if (!targetUrl) return;
        var timer = window.setInterval(function () {
          remaining -= 1;
          if (countdown) {
            countdown.textContent = String(Math.max(remaining, 0));
          }
          if (remaining <= 0) {
            window.clearInterval(timer);
          }
        }, 1000);
        window.setTimeout(function () {
          window.location.href = targetUrl;
        }, ${countdownSeconds} * 1000);
      })();
    </script>`
        : ''
    }
  </body>
</html>`;
  }

  private escapeHtml(value?: string | null) {
    if (!value) return '';
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private formatUserLabel(user?: User | null) {
    if (!user) return '—';
    const base =
      user.displayName ||
      user.username ||
      (user.firstName || user.lastName
        ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()
        : `ID ${user.telegramId}`);
    const handle =
      user.username && base.toLowerCase() !== user.username.toLowerCase()
        ? ` (@${user.username})`
        : '';
    return this.escapeHtml(`${base}${handle} · #${user.id}`);
  }

  private formatDonationDate(value?: Date | string | null) {
    if (!value) return '—';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toISOString().replace('T', ' ').slice(0, 16);
  }

  private buildAdminDonationLink(transactionId: number) {
    if (!this.adminPanelBase) return null;
    return `${this.adminPanelBase}/donations/transactions/${encodeURIComponent(
      String(transactionId),
    )}`;
  }

  private formatUsdAmount(amount: number): string {
    const numeric = Number(amount);
    if (!Number.isFinite(numeric)) {
      return 'USDT';
    }
    const formatted = Number.isInteger(numeric)
      ? numeric.toString()
      : numeric.toFixed(2);
    return `${formatted} USDT`;
  }

  private formatTomanAmount(amount: number, lang: 'fa' | 'en'): string {
    const numeric = Number(amount);
    const label = lang === 'fa' ? 'تومان' : 'Toman';
    if (!Number.isFinite(numeric)) {
      return label;
    }
    const locale = lang === 'fa' ? 'fa-IR' : 'en-US';
    return `${numeric.toLocaleString(locale)} ${label}`;
  }

  private toRialAmount(amount: number): number {
    const numeric = Number(amount);
    if (!Number.isFinite(numeric)) {
      return 0;
    }
    return Math.round(numeric * 10);
  }

  private resolveZarinpalAmountRial(transaction: DonationTransaction): number {
    const metadataAmount = (transaction.metadata as Record<string, unknown> | null)
      ?.zarinpalAmountRial;
    if (typeof metadataAmount === 'number' && Number.isFinite(metadataAmount)) {
      return Math.round(metadataAmount);
    }
    return this.toRialAmount(Number(transaction.amount ?? 0));
  }

  private async buildZarinpalRedirectUrl(authority: string) {
    const { origin } = await this.getZarinpalConfig();
    const encoded = encodeURIComponent(authority);
    return `${origin}/api/donations/zarinpal/redirect?authority=${encoded}`;
  }

  private async resolveZarinpalGatewayUrl(transaction: DonationTransaction) {
    const metadataGateway = (transaction.metadata as Record<string, unknown> | null)
      ?.zarinpalGatewayUrl;
    if (typeof metadataGateway === 'string' && metadataGateway.trim()) {
      return metadataGateway;
    }
    const storedGateway = transaction.gatewayUrl ?? '';
    if (
      storedGateway &&
      !storedGateway.includes('/api/donations/zarinpal/redirect') &&
      /^https?:\/\//i.test(storedGateway)
    ) {
      return storedGateway;
    }
    const authority = transaction.reference ?? '';
    if (!authority) {
      return '';
    }
    const { gatewayBase } = await this.getZarinpalConfig();
    return `${gatewayBase}/${authority}`;
  }

  async renderZarinpalRedirect(authority: string) {
    const transaction = await this.donationTransactionsRepository.findOne({
      where: { reference: authority, provider: 'zarinpal' },
      relations: ['user', 'option'],
    });
    if (!transaction) {
      throw new NotFoundException('Donation not found');
    }
    const gatewayUrl = await this.resolveZarinpalGatewayUrl(transaction);
    return this.renderZarinpalRedirectPage({ transaction, gatewayUrl });
  }

  private getVazirmatnFontFaceCss(): string {
    if (this.vazirmatnFontFaceCss !== undefined) {
      return this.vazirmatnFontFaceCss;
    }
    const path = this.findVazirmatnFontPath();
    if (!path) {
      this.logger.warn(
        'Vazirmatn font not found; payment page will use fallback fonts.'
      );
      this.vazirmatnFontFaceCss = '';
      return this.vazirmatnFontFaceCss;
    }
    try {
      const buffer = readFileSync(path);
      const base64 = buffer.toString('base64');
      this.vazirmatnFontFaceCss =
        `@font-face { font-family: 'Vazirmatn'; src: url(data:font/ttf;base64,${base64}) format('truetype'); font-weight: 400; font-style: normal; font-display: swap; }`;
    } catch (error) {
      this.logger.warn(
        `Failed to load Vazirmatn font (${path}): ${(error as Error).message}`
      );
      this.vazirmatnFontFaceCss = '';
    }
    return this.vazirmatnFontFaceCss;
  }

  private findVazirmatnFontPath(): string | null {
    const candidates = [
      join(__dirname, '../../../assets/fonts/vazir/Vazirmatn-Regular.ttf'),
      join(__dirname, '../../assets/fonts/vazir/Vazirmatn-Regular.ttf'),
      join(
        process.cwd(),
        'dist/apps/backend/assets/fonts/vazir/Vazirmatn-Regular.ttf'
      ),
      join(
        process.cwd(),
        'apps/backend/src/assets/fonts/vazir/Vazirmatn-Regular.ttf'
      ),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }
}
