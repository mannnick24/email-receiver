import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { OauthToken } from '../../../src/database/entities/oauth-token.entity';
import { OAuthTokensService } from '../../../src/auth/oauth-tokens.service';
import { OAuthTokens } from '../../../src/providers/email-provider.interface';

const VALID_KEY = 'a'.repeat(64);

const makeToken = (overrides: Partial<OauthToken> = {}): OauthToken => ({
  id: 1,
  accountId: 1,
  accessToken: '',
  refreshToken: null,
  expiresAt: new Date(Date.now() + 3_600_000),
  tokenScope: 'Mail.ReadWrite',
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('OAuthTokensService', () => {
  let service: OAuthTokensService;
  let repo: jest.Mocked<Repository<OauthToken>>;

  beforeEach(async () => {
    const repoMock = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
    } as unknown as jest.Mocked<Repository<OauthToken>>;

    const module = await Test.createTestingModule({
      providers: [
        OAuthTokensService,
        {
          provide: getRepositoryToken(OauthToken),
          useValue: repoMock,
        },
        {
          provide: ConfigService,
          useValue: {
            get: (_: string) => ({ encryptionKey: VALID_KEY }),
          },
        },
      ],
    }).compile();

    service = module.get(OAuthTokensService);
    repo = module.get(getRepositoryToken(OauthToken));
  });

  it('should throw on missing / invalid encryption key', async () => {
    await expect(
      Test.createTestingModule({
        providers: [
          OAuthTokensService,
          { provide: getRepositoryToken(OauthToken), useValue: {} },
          {
            provide: ConfigService,
            useValue: { get: () => ({ encryptionKey: '' }) },
          },
        ],
      }).compile(),
    ).rejects.toThrow(/OAUTH_ENCRYPTION_KEY/);
  });

  it('saves a new token entity when none exists', async () => {
    repo.findOne.mockResolvedValue(null);
    repo.create.mockReturnValue(makeToken({ accessToken: '', refreshToken: null }));
    repo.save.mockResolvedValue(makeToken());

    const tokens: OAuthTokens = {
      accessToken: 'at_test',
      refreshToken: 'rt_test',
      expiresAt: new Date(Date.now() + 3_600_000),
      scope: 'Mail.ReadWrite',
    };

    await service.save(1, tokens);

    expect(repo.save).toHaveBeenCalledTimes(1);
    const saved = repo.save.mock.calls[0][0] as OauthToken;
    expect(saved.accessToken).not.toBe('at_test');
    expect(saved.refreshToken).not.toBeNull();
  });

  it('returns null when no token exists for the account', async () => {
    repo.findOne.mockResolvedValue(null);
    const result = await service.getValidTokens(1, { refreshToken: jest.fn() } as any);
    expect(result).toBeNull();
  });

  it('returns tokens without refreshing when they are still valid', async () => {
    const encrypted = await saveAndGetEncrypted(service, repo);
    repo.findOne.mockResolvedValue(encrypted);

    const provider = { refreshToken: jest.fn() };
    const result = await service.getValidTokens(1, provider);

    expect(provider.refreshToken).not.toHaveBeenCalled();
    expect(result?.accessToken).toBe('at_plaintext');
  });

  it('refreshes tokens when they are close to expiry', async () => {
    const expired = makeToken({
      expiresAt: new Date(Date.now() + 60_000),
    });

    const encAccessToken = (service as any).encrypt('at_expiring');
    const encRefreshToken = (service as any).encrypt('rt_expiring');
    expired.accessToken = encAccessToken;
    expired.refreshToken = encRefreshToken;
    repo.findOne.mockResolvedValue(expired);

    const freshTokens: OAuthTokens = {
      accessToken: 'at_new',
      refreshToken: null,
      expiresAt: new Date(Date.now() + 3_600_000),
      scope: null,
    };
    const provider = { refreshToken: jest.fn().mockResolvedValue(freshTokens) };

    repo.create.mockReturnValue(expired);
    repo.save.mockResolvedValue(expired);

    const result = await service.getValidTokens(1, provider);

    expect(provider.refreshToken).toHaveBeenCalledTimes(1);
    expect(result?.accessToken).toBe('at_new');
  });

  it('removes token row and returns null when token is expiring and no refresh token is available', async () => {
    const expiring = makeToken({
      expiresAt: new Date(Date.now() + 60_000),
    });

    expiring.accessToken = (service as any).encrypt('at_expiring_no_rt');
    expiring.refreshToken = null;
    repo.findOne.mockResolvedValue(expiring);
    repo.delete.mockResolvedValue({} as any);

    const provider = { refreshToken: jest.fn() };
    const result = await service.getValidTokens(1, provider as any);

    expect(provider.refreshToken).not.toHaveBeenCalled();
    expect(repo.delete).toHaveBeenCalledWith({ accountId: 1 });
    expect(result).toBeNull();
  });

  it('hasToken returns false when no token row exists', async () => {
    repo.count.mockResolvedValue(0);
    await expect(service.hasToken(99)).resolves.toBe(false);
  });

  it('hasUsableToken returns true when token is not close to expiry', async () => {
    repo.findOne.mockResolvedValue(
      makeToken({
        expiresAt: new Date(Date.now() + 3_600_000),
      }),
    );

    await expect(service.hasUsableToken(1)).resolves.toBe(true);
  });

  it('hasUsableToken returns false when token is expiring and no refresh token exists', async () => {
    repo.findOne.mockResolvedValue(
      makeToken({
        expiresAt: new Date(Date.now() + 60_000),
        refreshToken: null,
      }),
    );

    await expect(service.hasUsableToken(1)).resolves.toBe(false);
  });
});

async function saveAndGetEncrypted(
  service: OAuthTokensService,
  repo: jest.Mocked<Repository<OauthToken>>,
): Promise<OauthToken> {
  repo.findOne.mockResolvedValue(null);
  const entity = makeToken({ accessToken: '', refreshToken: null });
  repo.create.mockReturnValue(entity);
  repo.save.mockImplementation(async (e) => e as OauthToken);

  await service.save(1, {
    accessToken: 'at_plaintext',
    refreshToken: null,
    expiresAt: new Date(Date.now() + 3_600_000),
    scope: null,
  });

  return repo.save.mock.calls[0][0] as OauthToken;
}
