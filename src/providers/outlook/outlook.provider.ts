import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuthorizationCodeRequest,
  ConfidentialClientApplication,
  RefreshTokenRequest,
} from '@azure/msal-node';
import { Client } from '@microsoft/microsoft-graph-client';
import { AppConfig } from '../../config/configuration';
import { EmailAccount } from '../../database/entities/email-account.entity';
import {
  EmailAttachment,
  FolderEmailCounts,
  HydratedEmail,
  IEmailProvider,
  LightweightEmailHeader,
  OAuthTokens,
  ProviderType,
} from '../email-provider.interface';
import { GraphRecipient, OutlookAuthState } from './outlook.types';
import * as crypto from 'crypto';

@Injectable()
export class OutlookEmailProvider implements IEmailProvider {
  readonly providerType = ProviderType.OUTLOOK;
  private readonly logger = new Logger(OutlookEmailProvider.name);
  private readonly msalApp: ConfidentialClientApplication;
  private readonly scopes: string[];
  private readonly redirectUri: string;
  private readonly fetchLookbackDays: number;
  private readonly wellKnownFolderIds = new Set([
    'archive',
    'clutter',
    'conflicts',
    'conversationhistory',
    'deleteditems',
    'drafts',
    'inbox',
    'junkemail',
    'localfailures',
    'msgfolderroot',
    'outbox',
    'recoverableitemsdeletions',
    'scheduled',
    'searchfolders',
    'sentitems',
    'serverfailures',
    'syncissues',
  ]);

  constructor(private readonly config: ConfigService<AppConfig>) {
    const cfg = config.get('outlook', { infer: true })!;

    this.scopes = cfg.scopes;
    this.redirectUri = cfg.redirectUri;
    this.fetchLookbackDays = Number.isFinite(cfg.fetchLookbackDays) && cfg.fetchLookbackDays > 0
      ? cfg.fetchLookbackDays
      : 7;

    this.msalApp = new ConfidentialClientApplication({
      auth: {
        clientId: cfg.clientId,
        clientSecret: cfg.clientSecret,
        authority: `https://login.microsoftonline.com/${cfg.tenantId}`,
      },
    });
  }

  async getAuthUrl(accountId: number, redirectUri: string): Promise<string> {
    const state: OutlookAuthState = {
      accountId,
      nonce: crypto.randomBytes(16).toString('hex'),
    };

    return this.msalApp.getAuthCodeUrl({
      scopes: this.scopes,
      redirectUri,
      state: Buffer.from(JSON.stringify(state)).toString('base64'),
    });
  }

  async exchangeCode(code: string, encodedState: string, redirectUri: string): Promise<OAuthTokens> {
    const request: AuthorizationCodeRequest = {
      code,
      scopes: this.scopes,
      redirectUri,
    };

    const response = await this.msalApp.acquireTokenByCode(request);

    return {
      accessToken: response.accessToken,
      refreshToken: null,
      expiresAt: response.expiresOn ?? new Date(Date.now() + 3600_000),
      scope: response.scopes.join(' '),
    };
  }

  async refreshToken(tokens: OAuthTokens): Promise<OAuthTokens> {
    if (!tokens.refreshToken) {
      throw new Error('No refresh token available for Outlook account');
    }

    const request: RefreshTokenRequest = {
      refreshToken: tokens.refreshToken,
      scopes: this.scopes,
    };

    const response = await this.msalApp.acquireTokenByRefreshToken(request);

    if (!response) {
      throw new Error('Outlook token refresh returned null');
    }

    return {
      accessToken: response.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: response.expiresOn ?? new Date(Date.now() + 3600_000),
      scope: response.scopes.join(' '),
    };
  }

  async fetchNewEmails(
    account: EmailAccount,
    tokens: OAuthTokens,
  ): Promise<LightweightEmailHeader[]> {
    const client = this.buildClient(tokens.accessToken);
    const folder = encodeURIComponent(account.pollFolder);
    const lookbackStart = new Date(
      Date.now() - this.fetchLookbackDays * 24 * 60 * 60 * 1000,
    ).toISOString();
    const filter = `isRead eq false and isDraft eq false and receivedDateTime ge ${lookbackStart}`;

    this.logger.log(
      `fetchNewEmails: account id=${account.id} (${account.emailAddress}) folder="${account.pollFolder}" lookbackDays=${this.fetchLookbackDays} tokenScope="${tokens.scope}" tokenExpiresAt=${tokens.expiresAt.toISOString()}`,
    );
    this.logger.debug(`fetchNewEmails: Graph filter="${filter}"`);

    let response: { value: any[] };
    try {
      response = await client
        .api(`/me/mailFolders/${folder}/messages`)
        .filter(filter)
        .orderby('receivedDateTime desc')
        .top(50)
        .select(
          'id,subject,from,toRecipients,ccRecipients,receivedDateTime,hasAttachments,internetMessageId',
        )
        .get() as { value: any[] };
    } catch (err: any) {
      this.logger.error(
        `fetchNewEmails: Graph API error for account id=${account.id} — code=${err?.code} status=${err?.statusCode} message=${err?.message}`,
      );
      throw err;
    }

    this.logger.log(
      `fetchNewEmails: account id=${account.id} got ${response.value?.length || 0} unread message(s) since ${lookbackStart}`,
    );

    return (response.value || []).map((msg: any) =>
      this.toHeader(msg, account.id),
    );
  }

  async fetchEmail(
    account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
  ): Promise<HydratedEmail> {
    const client = this.buildClient(tokens.accessToken);
    const encodedMessageId = encodeURIComponent(messageId);

    const msg: any = await client
      .api(`/me/messages/${encodedMessageId}`)
      .expand('attachments')
      .select('id,subject,from,toRecipients,ccRecipients,receivedDateTime,hasAttachments,internetMessageId,body,internetMessageHeaders')
      .get();

    const header = this.toHeader(msg, account.id);
    const rawHeaders: Record<string, string> = {};

    if (msg.internetMessageHeaders) {
      for (const h of msg.internetMessageHeaders) {
        if (h.name && h.value) {
          rawHeaders[h.name.toLowerCase()] = h.value;
        }
      }
    }

    const attachments: EmailAttachment[] = (msg.attachments || []).map((a: any) => ({
      name: a.name || '',
      contentType: a.contentType || 'application/octet-stream',
      size: a.size || 0,
      contentId: a.contentId || undefined,
    }));

    return {
      ...header,
      bodyHtml: msg.body?.contentType === 'html' ? msg.body.content ?? undefined : undefined,
      bodyText: msg.body?.contentType === 'text' ? msg.body.content ?? undefined : undefined,
      attachments,
      rawHeaders,
    };
  }

  async markAsRead(
    _account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
  ): Promise<void> {
    const client = this.buildClient(tokens.accessToken);
    const encodedMessageId = encodeURIComponent(messageId);
    await client.api(`/me/messages/${encodedMessageId}`).patch({ isRead: true });
  }

  async moveToFolder(
    _account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
    folderId: string,
  ): Promise<void> {
    const client = this.buildClient(tokens.accessToken);
    const encodedMessageId = encodeURIComponent(messageId);
    const destinationId = await this.resolveFolderId(
      client,
      folderId,
      'archive',
      'archive',
      true,
    );
    await client
      .api(`/me/messages/${encodedMessageId}/move`)
      .post({ destinationId });
  }

  async getFolderEmailCounts(
    account: EmailAccount,
    tokens: OAuthTokens,
  ): Promise<FolderEmailCounts> {
    const client = this.buildClient(tokens.accessToken);

    const pollFolderId = await this.resolveFolderId(client, account.pollFolder, 'inbox', 'poll');
    const archiveFolderId = await this.resolveFolderId(
      client,
      account.archiveFolder,
      'archive',
      'archive',
      true,
    );

    const [pollFolder, archiveFolder] = await Promise.all([
      this.fetchFolderInfo(client, pollFolderId),
      this.fetchFolderInfo(client, archiveFolderId),
    ]);

    return {
      pollFolderName: pollFolder.displayName || account.pollFolder || 'Inbox',
      pollFolderCount: pollFolder.totalItemCount || 0,
      pollFolderUnreadCount: pollFolder.unreadItemCount || 0,
      pollFolderReadCount: Math.max(
        0,
        (pollFolder.totalItemCount || 0) - (pollFolder.unreadItemCount || 0),
      ),
      archiveFolderName: archiveFolder.displayName || account.archiveFolder || 'Archive',
      archiveFolderCount: archiveFolder.totalItemCount || 0,
    };
  }

  private async resolveFolderId(
    client: Client,
    folderRef: string,
    fallbackWellKnown: string,
    context: 'poll' | 'archive',
    createIfMissing = false,
  ): Promise<string> {
    const trimmed = (folderRef || '').trim();
    if (!trimmed) {
      return fallbackWellKnown;
    }

    const normalised = trimmed.toLowerCase();
    if (this.wellKnownFolderIds.has(normalised)) {
      return normalised;
    }

    const escapedName = trimmed.replace(/'/g, "''");
    const response = await client
      .api('/me/mailFolders')
      .filter(`displayName eq '${escapedName}'`)
      .select('id,displayName')
      .top(1)
      .get() as { value?: Array<{ id?: string; displayName?: string }> };

    const match = response.value?.find((f) => Boolean(f.id));
    if (match?.id) {
      return match.id;
    }

    if (createIfMissing && context === 'archive') {
      const created = await this.createFolderByDisplayName(client, trimmed);
      if (created?.id) {
        this.logger.log(
          `Created archive folder '${trimmed}' with id=${created.id}`,
        );
        return created.id;
      }
    }

    this.logger.warn(
      `${context} folder '${trimmed}' not found by display name; defaulting to '${fallbackWellKnown}'.`,
    );
    return fallbackWellKnown;
  }

  private async createFolderByDisplayName(
    client: Client,
    displayName: string,
  ): Promise<{ id?: string } | null> {
    try {
      const created = await client
        .api('/me/mailFolders')
        .post({ displayName }) as { id?: string };
      return created || null;
    } catch (err) {
      this.logger.warn(
        `Failed to create archive folder '${displayName}'; falling back to default archive folder.`,
      );
      this.logger.debug(`Archive folder create error: ${String(err)}`);
      return null;
    }
  }

  private async fetchFolderInfo(
    client: Client,
    folderId: string,
  ): Promise<{ displayName?: string; totalItemCount?: number; unreadItemCount?: number }> {
    const encodedFolderId = encodeURIComponent(folderId);
    return await client
      .api(`/me/mailFolders/${encodedFolderId}`)
      .select('id,displayName,totalItemCount,unreadItemCount')
      .get() as { displayName?: string; totalItemCount?: number; unreadItemCount?: number };
  }

  private buildClient(accessToken: string): Client {
    return Client.init({
      authProvider: (done) => done(null, accessToken),
    });
  }

  private toHeader(msg: any, accountId: number): LightweightEmailHeader {
    const messageId = msg.id ?? '';

    const mapRecipient = (r: GraphRecipient) => ({
      name: r.emailAddress?.name ?? '',
      address: r.emailAddress?.address ?? '',
    });

    return {
      messageId,
      internetMessageId: msg.internetMessageId ?? '',
      subject: msg.subject ?? '(no subject)',
      from: msg.from ? mapRecipient(msg.from as unknown as GraphRecipient) : { name: '', address: '' },
      to: (msg.toRecipients ?? []).map((r: any) => mapRecipient(r as unknown as GraphRecipient)),
      cc: (msg.ccRecipients ?? []).map((r: any) => mapRecipient(r as unknown as GraphRecipient)),
      receivedAt: msg.receivedDateTime ? new Date(msg.receivedDateTime) : new Date(),
      hasAttachments: msg.hasAttachments ?? false,
      sizeInBytes: Number((msg as any).size ?? 0),
      cacheKey: `${accountId}:${messageId}`,
    };
  }
}
