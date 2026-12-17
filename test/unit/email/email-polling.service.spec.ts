import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailAccount } from '../../../src/database/entities/email-account.entity';
import { EmailProviderFactory } from '../../../src/providers/email-provider.factory';
import { OAuthTokensService } from '../../../src/auth/oauth-tokens.service';
import { QueueService } from '../../../src/queue/queue.service';
import { EmailHeaderCache } from '../../../src/email/email-header.cache';
import { EmailPollingService } from '../../../src/email/email-polling.service';
import { ProviderType } from '../../../src/database/entities/email-provider.entity';
import { ConfigService } from '@nestjs/config';
import { HydratedEmail, LightweightEmailHeader } from '../../../src/providers/email-provider.interface';
import { EmailService } from '../../../src/email/email.service';

const makeAccount = (): EmailAccount =>
  ({
    id: 1,
    orgId: 42,
    emailAddress: 'test@example.com',
    provider: { id: 1, name: ProviderType.OUTLOOK },
    pollFolder: 'Inbox',
    archiveFolder: 'ProcessedByCC',
    pollIntervalSeconds: 60,
    enabled: true,
  } as EmailAccount);

const makeHeader = (): LightweightEmailHeader => ({
  messageId: 'graph-id-abc',
  internetMessageId: '<abc@mail.com>',
  subject: 'Hello',
  from: { name: 'Alice', address: 'alice@example.com' },
  to: [{ name: 'Bob', address: 'bob@example.com' }],
  cc: [],
  receivedAt: new Date(),
  hasAttachments: false,
  sizeInBytes: 500,
  cacheKey: '1:graph-id-abc',
});

const makeHydratedEmail = (): HydratedEmail => ({
  ...makeHeader(),
  bodyHtml: '<p>Hello</p>',
  bodyText: 'Hello',
  attachments: [],
  rawHeaders: {},
});

describe('EmailPollingService', () => {
  let service: EmailPollingService;
  let accountRepo: jest.Mocked<Pick<Repository<EmailAccount>, 'find'>>;
  let providerFactory: jest.Mocked<EmailProviderFactory>;
  let tokensService: jest.Mocked<OAuthTokensService>;
  let queueService: jest.Mocked<QueueService>;
  let headerCache: jest.Mocked<EmailHeaderCache>;
  let emailService: jest.Mocked<Pick<EmailService, 'storeHeader'>>;
  let mockProvider: any;

  beforeEach(async () => {
    mockProvider = {
      fetchNewEmails: jest.fn(),
      fetchEmail: jest.fn().mockResolvedValue(makeHydratedEmail()),
      markAsRead: jest.fn().mockResolvedValue(undefined),
      moveToFolder: jest.fn().mockResolvedValue(undefined),
    };

    accountRepo = { find: jest.fn() };
    providerFactory = { getProvider: jest.fn().mockReturnValue(mockProvider) } as any;
    tokensService = { getValidTokens: jest.fn() } as any;
    queueService = { publish: jest.fn().mockResolvedValue(undefined) } as any;
    headerCache = { set: jest.fn(), get: jest.fn() } as any;
    emailService = { storeHeader: jest.fn().mockResolvedValue(undefined) } as any;

    const module = await Test.createTestingModule({
      providers: [
        EmailPollingService,
        { provide: getRepositoryToken(EmailAccount), useValue: accountRepo },
        { provide: EmailProviderFactory, useValue: providerFactory },
        { provide: OAuthTokensService, useValue: tokensService },
        { provide: QueueService, useValue: queueService },
        { provide: EmailHeaderCache, useValue: headerCache },
        { provide: EmailService, useValue: emailService },
        { provide: ConfigService, useValue: { get: () => ({ intervalMs: 60000 }) } },
      ],
    }).compile();

    service = module.get(EmailPollingService);
  });

  it('skips accounts with no valid tokens', async () => {
    accountRepo.find.mockResolvedValue([makeAccount()]);
    tokensService.getValidTokens.mockResolvedValue(null);

    await service.poll();

    expect(mockProvider.fetchNewEmails).not.toHaveBeenCalled();
    expect(queueService.publish).not.toHaveBeenCalled();
  });

  it('stores header in cache and publishes to queue for each new email', async () => {
    const account = makeAccount();
    accountRepo.find.mockResolvedValue([account]);
    tokensService.getValidTokens.mockResolvedValue({
      accessToken: 'at',
      refreshToken: null,
      expiresAt: new Date(Date.now() + 3_600_000),
      scope: null,
    });
    mockProvider.fetchNewEmails.mockResolvedValue([makeHeader()]);

    await service.poll();

    expect(headerCache.set).toHaveBeenCalledWith(expect.objectContaining({ messageId: 'graph-id-abc' }));
    expect(emailService.storeHeader).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ messageId: 'graph-id-abc' }),
    );
    expect(queueService.publish).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'EMAIL_RECEIVED', orgId: 42 }),
    );
    expect(mockProvider.markAsRead).not.toHaveBeenCalled();
    expect(mockProvider.moveToFolder).not.toHaveBeenCalled();
  });

  it('does not throw if fetchNewEmails fails for one account', async () => {
    accountRepo.find.mockResolvedValue([makeAccount()]);
    tokensService.getValidTokens.mockResolvedValue({ accessToken: 'at', refreshToken: null, expiresAt: new Date(Date.now() + 3_600_000), scope: null });
    mockProvider.fetchNewEmails.mockRejectedValue(new Error('Graph API down'));

    await expect(service.poll()).resolves.not.toThrow();
  });
});
