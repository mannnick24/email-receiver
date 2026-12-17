import { Module } from '@nestjs/common';
import { EmailProviderFactory } from './email-provider.factory';
import { OutlookEmailProvider } from './outlook/outlook.provider';
import { GmailEmailProvider } from './gmail/gmail.provider';

@Module({
  providers: [EmailProviderFactory, OutlookEmailProvider, GmailEmailProvider],
  exports: [EmailProviderFactory],
})
export class ProvidersModule {}
