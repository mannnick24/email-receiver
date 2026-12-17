import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../../../src/auth/auth.service';
import { OAuthTokensService } from '../../../src/auth/oauth-tokens.service';
import { EmailProviderFactory } from '../../../src/providers/email-provider.factory';
import { EmailAccount } from '../../../src/database/entities/email-account.entity';
import { ProviderType } from '../../../src/database/entities/email-provider.entity';

const makeAccount = (): EmailAccount =>
  ({
    id: 1,
    orgId: 1,
    emailAddress: 'test@example.com',
    displayName: 'Test',
    providerId: 1,
    provider: { id: 1, name: ProviderType.OUTLOOK } as any,
    pollFolder: 'Inbox',
    archiveFolder: 'ProcessedByCC',
    pollIntervalSeconds: 60,
    enabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as EmailAccount);

describe('AuthService', () => {
  let service: AuthService;
  let accountRepo: jest.Mocked<Pick<Repository<EmailAccount>, 'findOne'>>;
  let providerFactory: jest.Mocked<EmailProviderFactory>;
  let tokensService: jest.Mocked<OAuthTokensService>;

  beforeEach(async () => {
    accountRepo = { findOne: jest.fn() };
    providerFactory = { getProvider: jest.fn() } as any;
    tokensService = { save: jest.fn(), delete: jest.fn() } as any;

    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(EmailAccount), useValue: accountRepo },
        { provide: EmailProviderFactory, useValue: providerFactory },
        { provide: OAuthTokensService, useValue: tokensService },
        {
          provide: ConfigService,
          useValue: {
            get: () => ({ redirectUri: 'http://localhost:3800/auth/outlook/callback' }),
          },
        },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  it('throws NotFoundException when account does not exist', async () => {
    accountRepo.findOne.mockResolvedValue(null);
    await expect(service.getAuthUrl('outlook', 42)).rejects.toThrow(NotFoundException);
  });

  it('returns auth URL from provider', async () => {
    accountRepo.findOne.mockResolvedValue(makeAccount());
    const mockProvider = { getAuthUrl: jest.fn().mockResolvedValue('https://auth.url') };
    providerFactory.getProvider.mockReturnValue(mockProvider as any);

    const url = await service.getAuthUrl('outlook', 1);
    expect(url).toBe('https://auth.url');
    expect(mockProvider.getAuthUrl).toHaveBeenCalledWith(1, expect.any(String));
  });

  it('handleCallback stores tokens and returns accountId', async () => {
    const state = Buffer.from(JSON.stringify({ accountId: 1 })).toString('base64');
    const mockTokens = {
      accessToken: 'at',
      refreshToken: null,
      expiresAt: new Date(),
      scope: null,
    };
    const mockProvider = { exchangeCode: jest.fn().mockResolvedValue(mockTokens) };
    providerFactory.getProvider.mockReturnValue(mockProvider as any);
    tokensService.save.mockResolvedValue();

    const result = await service.handleCallback('outlook', 'code123', state);
    expect(result.accountId).toBe(1);
    expect(tokensService.save).toHaveBeenCalledWith(1, mockTokens);
  });

  it('disconnectAccount deletes tokens', async () => {
    tokensService.delete.mockResolvedValue();
    await service.disconnectAccount(5);
    expect(tokensService.delete).toHaveBeenCalledWith(5);
  });
});
