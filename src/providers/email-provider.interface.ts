import { EmailAccount } from '../database/entities/email-account.entity';
export { ProviderType } from '../database/entities/email-provider.entity';

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  scope: string | null;
}

export interface EmailRecipient {
  name: string;
  address: string;
}

export interface LightweightEmailHeader {
  messageId: string;
  internetMessageId: string;
  subject: string;
  from: EmailRecipient;
  to: EmailRecipient[];
  cc: EmailRecipient[];
  receivedAt: Date;
  hasAttachments: boolean;
  sizeInBytes: number;
  cacheKey: string;
  completedAt?: Date | null;
}

export interface EmailAttachment {
  name: string;
  contentType: string;
  size: number;
  contentId?: string;
}

export interface HydratedEmail extends LightweightEmailHeader {
  bodyHtml?: string;
  bodyText?: string;
  attachments: EmailAttachment[];
  rawHeaders: Record<string, string>;
}

export interface FolderEmailCounts {
  pollFolderName: string;
  pollFolderCount: number;
  pollFolderUnreadCount: number;
  pollFolderReadCount: number;
  archiveFolderName: string;
  archiveFolderCount: number;
}

export const EMAIL_PROVIDER_TOKEN = 'EMAIL_PROVIDER';

export interface IEmailProvider {
  readonly providerType: string;
  getAuthUrl(accountId: number, redirectUri: string): Promise<string>;
  exchangeCode(code: string, state: string, redirectUri: string): Promise<OAuthTokens>;
  refreshToken(tokens: OAuthTokens): Promise<OAuthTokens>;
  fetchNewEmails(
    account: EmailAccount,
    tokens: OAuthTokens,
  ): Promise<LightweightEmailHeader[]>;
  fetchEmail(
    account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
  ): Promise<HydratedEmail>;
  markAsRead(
    account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
  ): Promise<void>;
  moveToFolder(
    account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
    folderId: string,
  ): Promise<void>;
  getFolderEmailCounts(
    account: EmailAccount,
    tokens: OAuthTokens,
  ): Promise<FolderEmailCounts>;
}
