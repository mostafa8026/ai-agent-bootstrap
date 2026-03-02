import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProxyPool } from './entities/proxy.entity';
import { CreateProxyDto } from './dto/create-proxy.dto';
import { UpdateProxyDto } from './dto/update-proxy.dto';
import { ProxyReportDto } from './dto/proxy-report.dto';

export type ProxyPoolItem = {
  id: number;
  name: string;
  url: string;
  active: boolean;
  successCount: number;
  failureCount: number;
  successRate: number | null;
  lastSuccessAt?: Date | null;
  lastFailureAt?: Date | null;
  lastFailureReason?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
};

export type ProxyPoolBotItem = {
  id: number;
  url: string;
};

@Injectable()
export class ProxiesService {
  constructor(
    @InjectRepository(ProxyPool)
    private readonly proxyRepository: Repository<ProxyPool>,
  ) {}

  async findAll(): Promise<ProxyPoolItem[]> {
    const items = await this.proxyRepository.find({ order: { id: 'ASC' } });
    return items.map((item) => this.serialize(item));
  }

  async create(dto: CreateProxyDto): Promise<ProxyPoolItem> {
    const created = this.proxyRepository.create({
      name: dto.name.trim(),
      url: dto.url.trim(),
      active: dto.active ?? true,
    });
    const saved = await this.proxyRepository.save(created);
    return this.serialize(saved);
  }

  async update(id: number, dto: UpdateProxyDto): Promise<ProxyPoolItem> {
    const existing = await this.proxyRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Proxy not found');
    }
    if (typeof dto.name === 'string') {
      existing.name = dto.name.trim();
    }
    if (typeof dto.url === 'string') {
      existing.url = dto.url.trim();
    }
    if (typeof dto.active === 'boolean') {
      existing.active = dto.active;
    }
    const saved = await this.proxyRepository.save(existing);
    return this.serialize(saved);
  }

  async remove(id: number): Promise<void> {
    const existing = await this.proxyRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Proxy not found');
    }
    await this.proxyRepository.remove(existing);
  }

  async listActive(): Promise<ProxyPoolBotItem[]> {
    const items = await this.proxyRepository.find({
      where: { active: true },
      order: { id: 'ASC' },
    });
    return items.map((item) => ({ id: item.id, url: item.url }));
  }

  async recordResult(id: number, dto: ProxyReportDto): Promise<ProxyPoolItem> {
    const existing = await this.proxyRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Proxy not found');
    }
    const now = new Date();
    if (dto.ok) {
      existing.successCount = (existing.successCount ?? 0) + 1;
      existing.lastSuccessAt = now;
    } else {
      existing.failureCount = (existing.failureCount ?? 0) + 1;
      existing.lastFailureAt = now;
      if (typeof dto.error === 'string') {
        existing.lastFailureReason = dto.error.slice(0, 200);
      }
    }
    const saved = await this.proxyRepository.save(existing);
    return this.serialize(saved);
  }

  async resetStats(id: number): Promise<ProxyPoolItem> {
    const existing = await this.proxyRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Proxy not found');
    }
    existing.successCount = 0;
    existing.failureCount = 0;
    existing.lastSuccessAt = null;
    existing.lastFailureAt = null;
    existing.lastFailureReason = null;
    const saved = await this.proxyRepository.save(existing);
    return this.serialize(saved);
  }

  private serialize(entity: ProxyPool): ProxyPoolItem {
    const successCount = typeof entity.successCount === 'number' ? entity.successCount : 0;
    const failureCount = typeof entity.failureCount === 'number' ? entity.failureCount : 0;
    const total = successCount + failureCount;
    return {
      id: entity.id,
      name: entity.name,
      url: entity.url,
      active: entity.active,
      successCount,
      failureCount,
      successRate: total > 0 ? successCount / total : null,
      lastSuccessAt: entity.lastSuccessAt ?? null,
      lastFailureAt: entity.lastFailureAt ?? null,
      lastFailureReason: entity.lastFailureReason ?? null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
