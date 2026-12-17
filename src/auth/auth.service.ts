import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { EmailAccount } from '../database/entities/email-account.entity';
import { EmailProviderFactory } from '../providers/email-provider.factory';
import { OAuthTokensService } from './oauth-tokens.service';
import { AppConfig } from '../config/configuration';
import { ProviderType } from '../providers/email-provider.interface';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(EmailAccount)
    private readonly accountRepo: Repository<EmailAccount>,
    private readonly providerFactory: EmailProviderFactory,
    private readonly tokensService: OAuthTokensService,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  async getAuthUrl(providerName: string, accountId: number): Promise<string> {
    const account = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException(`EmailAccount not found: id=${accountId}`);
    }

    const providerType = this.normaliseProviderType(providerName);
    const provider = this.providerFactory.getProvider(providerType);
    const redirectUri = this.getRedirectUri(providerType);
    return provider.getAuthUrl(accountId, redirectUri);
  }

  async handleCallback(
    providerName: string,
    code: string,
    state: string,
  ): Promise<{ accountId: number }> {
    const providerType = this.normaliseProviderType(providerName);
    const provider = this.providerFactory.getProvider(providerType);
    const redirectUri = this.getRedirectUri(providerType);

    const tokens = await provider.exchangeCode(code, state, redirectUri);

    const statePayload = JSON.parse(
      Buffer.from(state, 'base64').toString('utf8'),
    ) as { accountId: number };

    await this.tokensService.save(statePayload.accountId, tokens);

    this.logger.log(`OAuth tokens stored for accountId=${statePayload.accountId}`);
    return { accountId: statePayload.accountId };
  }

  async disconnectAccount(accountId: number): Promise<void> {
    await this.tokensService.delete(accountId);
    this.logger.log(`Tokens revoked for accountId=${accountId}`);
  }

  private getRedirectUri(providerType: ProviderType): string {
    switch (providerType) {
      case ProviderType.GMAIL:
        return this.config.get('gmail', { infer: true })!.redirectUri;
      case ProviderType.OUTLOOK:
      default:
        return this.config.get('outlook', { infer: true })!.redirectUri;
    }
  }

  private normaliseProviderType(providerName: string): ProviderType {
    const normalised = providerName.trim().toUpperCase();
    switch (normalised) {
      case 'GMAIL':
      case 'GOOGLE':
        return ProviderType.GMAIL;
      case 'OUTLOOK':
      case 'MICROSOFT':
        return ProviderType.OUTLOOK;
      default:
        return normalised as ProviderType;
    }
  }
}
