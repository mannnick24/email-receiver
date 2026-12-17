import { Injectable, NotFoundException } from '@nestjs/common';
import { OutlookEmailProvider } from './outlook/outlook.provider';
import { GmailEmailProvider } from './gmail/gmail.provider';
import { IEmailProvider, ProviderType } from './email-provider.interface';

@Injectable()
export class EmailProviderFactory {
  constructor(
    private readonly outlookProvider: OutlookEmailProvider,
    private readonly gmailProvider: GmailEmailProvider,
  ) {}

  getProvider(providerType: string): IEmailProvider {
    switch (providerType) {
      case ProviderType.OUTLOOK:
        return this.outlookProvider;
      case ProviderType.GMAIL:
        return this.gmailProvider;
      default:
        throw new NotFoundException(`No provider registered for type: ${providerType}`);
    }
  }
}
