import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { EmailAccount } from '../database/entities/email-account.entity';
import { EmailProviderFactory } from '../providers/email-provider.factory';
import { OAuthTokensService } from '../auth/oauth-tokens.service';
import { QueueService } from '../queue/queue.service';
import { EmailHeaderCache } from './email-header.cache';
import { LightweightEmailHeader } from '../providers/email-provider.interface';
import { AppConfig } from '../config/configuration';
import { EmailService } from './email.service';

@Injectable()
export class EmailPollingService {
  private readonly logger = new Logger(EmailPollingService.name);
  private isRunning = false;
  private pollCycleCounter = 0;

  constructor(
    @InjectRepository(EmailAccount)
    private readonly accountRepo: Repository<EmailAccount>,
    private readonly providerFactory: EmailProviderFactory,
    private readonly tokensService: OAuthTokensService,
    private readonly queueService: QueueService,
    private readonly headerCache: EmailHeaderCache,
    private readonly emailService: EmailService,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  @Interval('email-poll', 60_000)
  async poll(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('Previous poll cycle still in progress, skipping.');
      return;
    }

    const cycleId = ++this.pollCycleCounter;
    const cycleStartedAt = Date.now();
    this.isRunning = true;
    this.logger.log(`Poll cycle #${cycleId} started`);

    try {
      const accounts = await this.accountRepo.find({ where: { enabled: true } });
      this.logger.debug(`Poll cycle #${cycleId}: polling ${accounts.length} enabled account(s)`);

      const results = await Promise.allSettled(accounts.map((a) => this.pollAccount(a, cycleId)));
      const failed = results.filter((r) => r.status === 'rejected').length;
      if (failed > 0) {
        this.logger.warn(`Poll cycle #${cycleId}: ${failed} account task(s) rejected`);
      }
    } finally {
      this.isRunning = false;
      const durationMs = Date.now() - cycleStartedAt;
      this.logger.log(`Poll cycle #${cycleId} finished in ${durationMs}ms`);
    }
  }

  private async pollAccount(account: EmailAccount, cycleId: number): Promise<void> {
    const accountStartedAt = Date.now();
    this.logger.debug(
      `Poll cycle #${cycleId}: account id=${account.id} (${account.emailAddress}) start`,
    );

    const provider = this.providerFactory.getProvider(account.provider.name);
    const tokens = await this.tokensService.getValidTokens(account.id, provider);

    if (!tokens) {
      this.logger.warn(
        `Poll cycle #${cycleId}: no valid tokens for account id=${account.id} (${account.emailAddress}), skipping.`,
      );
      return;
    }

    let messages: LightweightEmailHeader[];
    const fetchStartedAt = Date.now();
    try {
      messages = await provider.fetchNewEmails(account, tokens);
    } catch (err) {
      this.logger.error(
        `Poll cycle #${cycleId}: fetchNewEmails failed for account id=${account.id}`,
        err,
      );
      return;
    }

    this.logger.log(
      `Poll cycle #${cycleId}: account id=${account.id} fetched ${messages.length} message(s) in ${Date.now() - fetchStartedAt}ms`,
    );

    if (messages.length > 0) {
      const alreadyStored = await this.emailService.getStoredMessageIds(
        account.id,
        messages.map((m) => m.messageId),
      );
      const before = messages.length;
      messages = messages.filter((m) => !alreadyStored.has(m.messageId));
      if (messages.length < before) {
        this.logger.debug(
          `Poll cycle #${cycleId}: account id=${account.id} skipping ${before - messages.length} already-stored message(s)`,
        );
      }
    }

    for (let idx = 0; idx < messages.length; idx++) {
      const header = messages[idx];
      this.logger.debug(
        `Poll cycle #${cycleId}: account id=${account.id} processing message ${idx + 1}/${messages.length} messageId=${header.messageId}`,
      );
      await this.processMessage(account, tokens, header, provider, cycleId);
    }

    this.logger.debug(
      `Poll cycle #${cycleId}: account id=${account.id} completed in ${Date.now() - accountStartedAt}ms`,
    );
  }

  private async processMessage(
    account: EmailAccount,
    tokens: { accessToken: string; refreshToken: string | null; expiresAt: Date; scope: string | null },
    header: LightweightEmailHeader,
    provider: ReturnType<EmailProviderFactory['getProvider']>,
    cycleId: number,
  ): Promise<void> {
    const messageStartedAt = Date.now();
    try {
      this.headerCache.set(header);
      await this.emailService.storeHeader(account.id, header);

      this.logger.debug(
        `Poll cycle #${cycleId}: messageId=${header.messageId} fetching full email payload`,
      );
      const email = await provider.fetchEmail(account, tokens, header.messageId);

      const mapRecipient = (r: { name: string; address: string }): string =>
        r.name ? `${r.name} <${r.address}>` : r.address;

      this.logger.debug(
        `Poll cycle #${cycleId}: messageId=${header.messageId} publishing EMAIL_RECEIVED event`,
      );
      await this.queueService.publish({
        eventType: 'EMAIL_RECEIVED',
        pollCycleId: cycleId,
        accountId: account.id,
        orgId: account.orgId,
        messageId: header.messageId,
        internetMessageId: header.internetMessageId,
        from: `${header.from.name} <${header.from.address}>`,
        to: email.to.map(mapRecipient),
        cc: email.cc.map(mapRecipient),
        subject: header.subject,
        receivedAt: header.receivedAt.toISOString(),
        cacheKey: header.cacheKey,
        bodyHtml: email.bodyHtml,
        bodyText: email.bodyText,
        hasAttachments: email.hasAttachments,
        attachmentNames: email.attachments.map((a) => a.name),
      });

      this.logger.log(
        `Poll cycle #${cycleId}: messageId=${header.messageId} stored and queued in ${Date.now() - messageStartedAt}ms`,
      );
    } catch (err) {
      this.logger.error(
        `Poll cycle #${cycleId}: failed to process messageId=${header.messageId} for account id=${account.id}`,
        err,
      );
    }
  }
}
