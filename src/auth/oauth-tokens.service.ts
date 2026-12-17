import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { OauthToken } from '../database/entities/oauth-token.entity';
import { OAuthTokens } from '../providers/email-provider.interface';
import { AppConfig } from '../config/configuration';
import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

@Injectable()
export class OAuthTokensService {
  private readonly logger = new Logger(OAuthTokensService.name);
  private readonly encKey: Buffer;

  constructor(
    @InjectRepository(OauthToken)
    private readonly tokenRepo: Repository<OauthToken>,
    private readonly config: ConfigService<AppConfig>,
  ) {
    const hexKey = config.get('oauth', { infer: true })!.encryptionKey;
    if (!hexKey || hexKey.length !== 64) {
      throw new Error(
        'OAUTH_ENCRYPTION_KEY must be a 64-character hex string (32 bytes). ' +
          'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
      );
    }
    this.encKey = Buffer.from(hexKey, 'hex');
  }

  async save(accountId: number, tokens: OAuthTokens): Promise<void> {
    const existing = await this.tokenRepo.findOne({ where: { accountId } });

    const entity = existing ?? this.tokenRepo.create({ accountId });
    entity.accessToken = this.encrypt(tokens.accessToken);
    entity.refreshToken = tokens.refreshToken ? this.encrypt(tokens.refreshToken) : null;
    entity.expiresAt = tokens.expiresAt;
    entity.tokenScope = tokens.scope;

    await this.tokenRepo.save(entity);
  }

  async getValidTokens(
    accountId: number,
    provider: { refreshToken(t: OAuthTokens): Promise<OAuthTokens> },
  ): Promise<OAuthTokens | null> {
    const entity = await this.tokenRepo.findOne({ where: { accountId } });
    if (!entity) {
      return null;
    }

    const tokens: OAuthTokens = {
      accessToken: this.decrypt(entity.accessToken),
      refreshToken: entity.refreshToken ? this.decrypt(entity.refreshToken) : null,
      expiresAt: entity.expiresAt,
      scope: entity.tokenScope,
    };

    const expiryThreshold = new Date(Date.now() + 5 * 60_000);
    if (tokens.expiresAt <= expiryThreshold) {
      if (!tokens.refreshToken) {
        this.logger.warn(
          `Token expired (or near expiry) with no refresh token for accountId=${accountId}; removing token row.`,
        );
        await this.delete(accountId);
        return null;
      }

      this.logger.log(`Refreshing token for accountId=${accountId}`);
      try {
        const refreshed = await provider.refreshToken(tokens);
        await this.save(accountId, refreshed);
        return refreshed;
      } catch (err) {
        this.logger.error(`Failed to refresh token for accountId=${accountId}`, err);
        return null;
      }
    }

    return tokens;
  }

  async delete(accountId: number): Promise<void> {
    await this.tokenRepo.delete({ accountId });
  }

  async hasToken(accountId: number): Promise<boolean> {
    return (await this.tokenRepo.count({ where: { accountId } })) > 0;
  }

  async hasUsableToken(accountId: number): Promise<boolean> {
    const entity = await this.tokenRepo.findOne({ where: { accountId } });
    if (!entity) {
      return false;
    }

    const expiryThreshold = new Date(Date.now() + 5 * 60_000);
    if (entity.expiresAt > expiryThreshold) {
      return true;
    }

    return Boolean(entity.refreshToken);
  }

  private encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, this.encKey, iv, {
      authTagLength: TAG_LENGTH,
    });
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]).toString('base64');
  }

  private decrypt(ciphertext: string): string {
    const buf = Buffer.from(ciphertext, 'base64');
    const iv = buf.subarray(0, IV_LENGTH);
    const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const encrypted = buf.subarray(IV_LENGTH + TAG_LENGTH);
    const decipher = crypto.createDecipheriv(ALGORITHM, this.encKey, iv, {
      authTagLength: TAG_LENGTH,
    });
    decipher.setAuthTag(tag);
    return decipher.update(encrypted) + decipher.final('utf8');
  }
}
