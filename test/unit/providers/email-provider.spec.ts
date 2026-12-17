import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { GmailEmailProvider } from '../../../src/providers/gmail/gmail.provider';
import { EmailProviderFactory } from '../../../src/providers/email-provider.factory';
import { OutlookEmailProvider } from '../../../src/providers/outlook/outlook.provider';
import { ProviderType } from '../../../src/providers/email-provider.interface';

describe('EmailProviderFactory', () => {
  let factory: EmailProviderFactory;
  let outlookProvider: jest.Mocked<OutlookEmailProvider>;
  let gmailProvider: jest.Mocked<GmailEmailProvider>;

  beforeEach(async () => {
    outlookProvider = { providerType: ProviderType.OUTLOOK } as any;
    gmailProvider = { providerType: ProviderType.GMAIL } as any;

    const module = await Test.createTestingModule({
      providers: [
        EmailProviderFactory,
        { provide: OutlookEmailProvider, useValue: outlookProvider },
        { provide: GmailEmailProvider, useValue: gmailProvider },
      ],
    }).compile();

    factory = module.get(EmailProviderFactory);
  });

  it('returns OutlookEmailProvider for OUTLOOK type', () => {
    expect(factory.getProvider('OUTLOOK')).toBe(outlookProvider);
  });

  it('returns GmailEmailProvider for GMAIL type', () => {
    expect(factory.getProvider('GMAIL')).toBe(gmailProvider);
  });

  it('throws NotFoundException for unknown provider type', () => {
    expect(() => factory.getProvider('IMAP')).toThrow(NotFoundException);
  });
});

