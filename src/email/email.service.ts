import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, IsNull, Repository } from 'typeorm';
import { EmailAccount } from '../database/entities/email-account.entity';
import { StoredEmail } from '../database/entities/stored-email.entity';
import { EmailProviderFactory } from '../providers/email-provider.factory';
import { OAuthTokensService } from '../auth/oauth-tokens.service';
import { EmailHeaderCache } from './email-header.cache';
import {
  FolderEmailCounts,
  HydratedEmail,
  LightweightEmailHeader,
} from '../providers/email-provider.interface';

export interface AccountEmailStatus extends FolderEmailCounts {
  accountId: number;
  storedEmailCount: number;
}

export interface PagedStoredEmails {
  items: LightweightEmailHeader[];
  total: number;
  page: number;
  pageSize: number;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    @InjectRepository(EmailAccount)
    private readonly accountRepo: Repository<EmailAccount>,
    @InjectRepository(StoredEmail)
    private readonly storedEmailRepo: Repository<StoredEmail>,
    private readonly providerFactory: EmailProviderFactory,
    private readonly tokensService: OAuthTokensService,
    private readonly headerCache: EmailHeaderCache,
  ) {}

  async listHeaders(
    accountId: number,
    page = 1,
    pageSize = 50,
    incompleteOnly = false,
  ): Promise<PagedStoredEmails> {
    const where: FindOptionsWhere<StoredEmail> = incompleteOnly
      ? { accountId, completedAt: IsNull() }
      : { accountId };

    const [rows, total] = await this.storedEmailRepo.findAndCount({
      where,
      order: { receivedAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return {
      items: rows.map((r) => this.toHeader(r)),
      total,
      page,
      pageSize,
    };
  }

  async getAccountStatus(accountId: number): Promise<AccountEmailStatus> {
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException(`EmailAccount not found: id=${accountId}`);
    }

    const provider = this.providerFactory.getProvider(account.provider.name);
    const tokens = await this.tokensService.getValidTokens(accountId, provider);
    if (!tokens) {
      throw new NotFoundException(
        `No valid tokens for accountId=${accountId}. Please re-authenticate.`,
      );
    }

    const folderCounts = await provider.getFolderEmailCounts(account, tokens);
    return {
      accountId,
      storedEmailCount: await this.storedEmailRepo.count({ where: { accountId } }),
      ...folderCounts,
    };
  }

  async storeHeader(accountId: number, header: LightweightEmailHeader): Promise<void> {
    const existing = await this.storedEmailRepo.findOne({
      where: { accountId, messageId: header.messageId },
    });

    const entity = existing ?? this.storedEmailRepo.create({ accountId, messageId: header.messageId });
    entity.internetMessageId = header.internetMessageId || null;
    entity.subject = header.subject;
    entity.fromName = header.from.name || null;
    entity.fromAddress = header.from.address;
    entity.toRecipients = JSON.stringify(header.to || []);
    entity.ccRecipients = JSON.stringify(header.cc || []);
    entity.receivedAt = header.receivedAt;
    entity.hasAttachments = header.hasAttachments;
    entity.sizeInBytes = header.sizeInBytes;
    entity.cacheKey = header.cacheKey;

    await this.storedEmailRepo.save(entity);
  }

  async completeEmail(accountId: number, messageId: string): Promise<void> {
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException(`EmailAccount not found: id=${accountId}`);
    }

    const provider = this.providerFactory.getProvider(account.provider.name);
    const tokens = await this.tokensService.getValidTokens(accountId, provider);
    if (!tokens) {
      throw new NotFoundException(
        `No valid tokens for accountId=${accountId}. Please re-authenticate.`,
      );
    }

    await provider.markAsRead(account, tokens, messageId);
    await provider.moveToFolder(account, tokens, messageId, account.archiveFolder);

    const updateResult = await this.storedEmailRepo.update(
      { accountId, messageId },
      { completedAt: new Date() },
    );

    if (!updateResult.affected) {
      throw new NotFoundException(
        `Stored email not found for accountId=${accountId} messageId=${messageId}`,
      );
    }

    const cacheKey = `${accountId}:${messageId}`;
    const cached = this.headerCache.get(cacheKey);
    if (cached) {
      cached.completedAt = new Date();
      this.headerCache.set(cached);
    }
  }

  async hydrateEmail(accountId: number, messageId: string): Promise<HydratedEmail> {
    const cacheKey = `${accountId}:${messageId}`;
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException(`EmailAccount not found: id=${accountId}`);
    }

    const provider = this.providerFactory.getProvider(account.provider.name);
    const tokens = await this.tokensService.getValidTokens(accountId, provider);
    if (!tokens) {
      throw new NotFoundException(
        `No valid tokens for accountId=${accountId}. Please re-authenticate.`,
      );
    }

    const hydrated = await provider.fetchEmail(account, tokens, messageId);

    const cached = this.headerCache.get(cacheKey);
    if (!cached) {
      this.headerCache.set(hydrated);
    }

    return hydrated;
  }

  async getStoredMessageIds(accountId: number, messageIds: string[]): Promise<Set<string>> {
    if (messageIds.length === 0) return new Set();
    const rows = await this.storedEmailRepo.find({
      where: { accountId, messageId: In(messageIds) },
      select: ['messageId'],
    });
    return new Set(rows.map((r) => r.messageId));
  }

  private toHeader(entity: StoredEmail): LightweightEmailHeader {
    return {
      messageId: entity.messageId,
      internetMessageId: entity.internetMessageId || '',
      subject: entity.subject,
      from: {
        name: entity.fromName || '',
        address: entity.fromAddress,
      },
      to: this.parseRecipients(entity.toRecipients),
      cc: this.parseRecipients(entity.ccRecipients),
      receivedAt: entity.receivedAt,
      hasAttachments: entity.hasAttachments,
      sizeInBytes: entity.sizeInBytes,
      cacheKey: entity.cacheKey,
      completedAt: entity.completedAt,
    };
  }

  private parseRecipients(value: string): Array<{ name: string; address: string }> {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}
