import { Injectable, Logger } from '@nestjs/common';
import { LRUCache } from 'lru-cache';
import { ConfigService } from '@nestjs/config';
import { LightweightEmailHeader } from '../providers/email-provider.interface';
import { AppConfig } from '../config/configuration';

@Injectable()
export class EmailHeaderCache {
  private readonly logger = new Logger(EmailHeaderCache.name);
  private readonly cache: LRUCache<string, LightweightEmailHeader>;

  constructor(config: ConfigService<AppConfig>) {
    const maxSize = config.get('cache', { infer: true })!.maxSize;
    this.cache = new LRUCache<string, LightweightEmailHeader>({ max: maxSize });
    this.logger.log(`Email header LRU cache initialised (max=${maxSize})`);
  }

  set(header: LightweightEmailHeader): void {
    this.cache.set(header.cacheKey, header);
  }

  get(cacheKey: string): LightweightEmailHeader | undefined {
    return this.cache.get(cacheKey);
  }

  listByAccountId(accountId: number): LightweightEmailHeader[] {
    const prefix = `${accountId}:`;
    const results: LightweightEmailHeader[] = [];
    for (const [key, value] of this.cache.entries()) {
      if (key.startsWith(prefix)) {
        results.push(value);
      }
    }
    return results.sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
  }

  delete(cacheKey: string): void {
    this.cache.delete(cacheKey);
  }

  get size(): number {
    return this.cache.size;
  }
}
