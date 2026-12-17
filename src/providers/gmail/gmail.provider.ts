import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailMessagePayload {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number; attachmentId?: string };
  filename?: string;
  parts?: GmailMessagePayload[];
}

interface GmailMessage {
  id: string;
  threadId?: string;
  internalDate?: string;
  sizeEstimate?: number;
  labelIds?: string[];
  payload?: GmailMessagePayload;
}

interface GmailLabel {
  id: string;
  name: string;
  messagesTotal?: number;
  messagesUnread?: number;
}

@Injectable()
export class GmailEmailProvider implements IEmailProvider {
  readonly providerType = ProviderType.GMAIL;
  private readonly logger = new Logger(GmailEmailProvider.name);
  private readonly acceptedMailScopes = new Set([
    'https://www.googleapis.com/auth/gmail.modify',
    'https://mail.google.com/',
  ]);
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;
  private readonly scopes: string[];
  private readonly fetchLookbackDays: number;

  private readonly knownSystemLabels = new Set([
    'INBOX',
    'SENT',
    'DRAFT',
    'TRASH',
    'SPAM',
    'STARRED',
    'IMPORTANT',
    'UNREAD',
    'CATEGORY_PERSONAL',
    'CATEGORY_SOCIAL',
    'CATEGORY_PROMOTIONS',
    'CATEGORY_UPDATES',
    'CATEGORY_FORUMS',
  ]);

  constructor(private readonly config: ConfigService<AppConfig>) {
    const cfg = config.get('gmail', { infer: true })!;
    this.clientId = cfg.clientId;
    this.clientSecret = cfg.clientSecret;
    this.redirectUri = cfg.redirectUri;
    this.scopes = cfg.scopes;
    this.fetchLookbackDays = Number.isFinite(cfg.fetchLookbackDays) && cfg.fetchLookbackDays > 0
      ? cfg.fetchLookbackDays
      : 7;
  }

  async getAuthUrl(accountId: number, redirectUri: string): Promise<string> {
    const state = Buffer.from(
      JSON.stringify({ accountId, nonce: this.randomNonce() }),
      'utf8',
    ).toString('base64');

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: redirectUri || this.redirectUri,
      response_type: 'code',
      scope: this.scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state,
      include_granted_scopes: 'true',
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(code: string, _state: string, redirectUri: string): Promise<OAuthTokens> {
    const body = new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: redirectUri || this.redirectUri,
      grant_type: 'authorization_code',
    });

    const tokenResponse = await this.fetchJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
      scope?: string;
    };

    if (!tokenResponse.access_token) {
      throw new Error('Google OAuth exchange did not return access_token');
    }

    const grantedScope = tokenResponse.scope || this.scopes.join(' ');
    this.assertRequiredScopes(grantedScope, 'OAuth code exchange');

    return {
      accessToken: tokenResponse.access_token,
      refreshToken: tokenResponse.refresh_token || null,
      expiresAt: new Date(Date.now() + (tokenResponse.expires_in || 3600) * 1000),
      scope: grantedScope,
    };
  }

  async refreshToken(tokens: OAuthTokens): Promise<OAuthTokens> {
    if (!tokens.refreshToken) {
      throw new Error('No refresh token available for Gmail account');
    }

    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    });

    const tokenResponse = await this.fetchJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }) as {
      access_token: string;
      expires_in: number;
      scope?: string;
    };

    if (!tokenResponse.access_token) {
      throw new Error('Gmail token refresh did not return access_token');
    }

    const grantedScope = tokenResponse.scope || tokens.scope || this.scopes.join(' ');
    this.assertRequiredScopes(grantedScope, 'OAuth token refresh');

    return {
      accessToken: tokenResponse.access_token,
      refreshToken: tokens.refreshToken,
      expiresAt: new Date(Date.now() + (tokenResponse.expires_in || 3600) * 1000),
      scope: grantedScope,
    };
  }

  async fetchNewEmails(
    account: EmailAccount,
    tokens: OAuthTokens,
  ): Promise<LightweightEmailHeader[]> {
    this.assertRequiredScopes(tokens.scope || '', 'fetchNewEmails');

    const pollLabelId = await this.resolveLabelId(tokens.accessToken, account.pollFolder, 'INBOX', false);

    // Exclude archive label so completed emails are never re-fetched, mirroring Outlook's folder-scoped query
    const archiveLabelName = (account.archiveFolder || 'ProcessedByCC').trim();
    const archiveExclusion = archiveLabelName
      ? ` -label:${archiveLabelName.includes(' ') ? `"${archiveLabelName}"` : archiveLabelName}`
      : '';
    const query = `is:unread newer_than:${this.fetchLookbackDays}d${archiveExclusion}`;

    const params = new URLSearchParams({
      maxResults: '50',
      q: query,
    });
    if (pollLabelId) {
      params.append('labelIds', pollLabelId);
    }

    const list = await this.gmailJson(
      tokens.accessToken,
      `/gmail/v1/users/me/messages?${params.toString()}`,
    ) as { messages?: Array<{ id: string }>; resultSizeEstimate?: number };

    const messages = list.messages || [];
    if (messages.length === 0) {
      return [];
    }

    const headers = await Promise.all(
      messages.map(async (m) => {
        try {
          const details = await this.gmailJson(
            tokens.accessToken,
            `/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject`,
          ) as GmailMessage;
          return this.toLightweightHeader(details, account.id);
        } catch (err) {
          this.logger.warn(`Failed to fetch Gmail message metadata id=${m.id}`);
          this.logger.debug(String(err));
          return null;
        }
      }),
    );

    return headers.filter((h): h is LightweightEmailHeader => Boolean(h));
  }

  async fetchEmail(
    account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
  ): Promise<HydratedEmail> {
    this.assertRequiredScopes(tokens.scope || '', 'fetchEmail');

    const msg = await this.gmailJson(
      tokens.accessToken,
      `/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    ) as GmailMessage;

    const header = this.toLightweightHeader(msg, account.id);
    const attachments: EmailAttachment[] = [];
    const body = this.extractBodyAndAttachments(msg.payload, attachments);

    const rawHeaders: Record<string, string> = {};
    for (const h of msg.payload?.headers || []) {
      rawHeaders[h.name.toLowerCase()] = h.value;
    }

    return {
      ...header,
      bodyHtml: body.html || undefined,
      bodyText: body.text || undefined,
      attachments,
      rawHeaders,
    };
  }

  async markAsRead(
    _account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
  ): Promise<void> {
    this.assertRequiredScopes(tokens.scope || '', 'markAsRead');

    await this.gmailJson(tokens.accessToken, `/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ removeLabelIds: ['UNREAD'] }),
    });
  }

  async moveToFolder(
    _account: EmailAccount,
    tokens: OAuthTokens,
    messageId: string,
    folderId: string,
  ): Promise<void> {
    this.assertRequiredScopes(tokens.scope || '', 'moveToFolder');

    const archiveLabelId = await this.resolveLabelId(
      tokens.accessToken,
      folderId,
      'ProcessedByCC',
      true,
    );

    const addLabelIds = archiveLabelId ? [archiveLabelId] : [];
    await this.gmailJson(tokens.accessToken, `/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        addLabelIds,
        removeLabelIds: ['INBOX'],
      }),
    });
  }

  async getFolderEmailCounts(
    account: EmailAccount,
    tokens: OAuthTokens,
  ): Promise<FolderEmailCounts> {
    this.assertRequiredScopes(tokens.scope || '', 'getFolderEmailCounts');

    const pollLabelId = await this.resolveLabelId(tokens.accessToken, account.pollFolder, 'INBOX', false);
    const archiveLabelId = await this.resolveLabelId(tokens.accessToken, account.archiveFolder, 'ProcessedByCC', true);

    const [pollLabel, archiveLabel] = await Promise.all([
      this.getLabel(tokens.accessToken, pollLabelId || 'INBOX'),
      this.getLabel(tokens.accessToken, archiveLabelId || 'ProcessedByCC'),
    ]);

    const pollTotal = pollLabel.messagesTotal || 0;
    const pollUnread = pollLabel.messagesUnread || 0;

    return {
      pollFolderName: pollLabel.name || account.pollFolder || 'Inbox',
      pollFolderCount: pollTotal,
      pollFolderUnreadCount: pollUnread,
      pollFolderReadCount: Math.max(0, pollTotal - pollUnread),
      archiveFolderName: archiveLabel.name || account.archiveFolder || 'ProcessedByCC',
      archiveFolderCount: archiveLabel.messagesTotal || 0,
    };
  }

  private async resolveLabelId(
    accessToken: string,
    folderRef: string,
    fallbackLabel: string,
    createIfMissing: boolean,
  ): Promise<string> {
    const trimmed = (folderRef || '').trim();
    if (!trimmed) {
      return fallbackLabel;
    }

    const upper = trimmed.toUpperCase();
    if (this.knownSystemLabels.has(upper)) {
      return upper;
    }

    const labels = await this.gmailJson(accessToken, '/gmail/v1/users/me/labels') as { labels?: GmailLabel[] };
    const match = (labels.labels || []).find((l) => l.name.toLowerCase() === trimmed.toLowerCase());
    if (match?.id) {
      return match.id;
    }

    if (createIfMissing) {
      const created = await this.gmailJson(accessToken, '/gmail/v1/users/me/labels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          labelListVisibility: 'labelShow',
          messageListVisibility: 'show',
        }),
      }) as GmailLabel;

      if (created?.id) {
        this.logger.log(`Created Gmail label '${trimmed}' id=${created.id}`);
        return created.id;
      }
    }

    this.logger.warn(
      `Gmail label '${trimmed}' not found; defaulting to '${fallbackLabel}'.`,
    );
    return fallbackLabel;
  }

  private async getLabel(accessToken: string, labelId: string): Promise<GmailLabel> {
    const safeId = encodeURIComponent(labelId);
    return await this.gmailJson(accessToken, `/gmail/v1/users/me/labels/${safeId}`) as GmailLabel;
  }

  private toLightweightHeader(msg: GmailMessage, accountId: number): LightweightEmailHeader {
    const headers = msg.payload?.headers || [];
    const subject = this.getHeader(headers, 'Subject') || '(no subject)';
    const fromRaw = this.getHeader(headers, 'From') || '';
    const toRaw = this.getHeader(headers, 'To') || '';
    const ccRaw = this.getHeader(headers, 'Cc') || '';
    const internetMessageId = this.getHeader(headers, 'Message-ID') || '';

    const from = this.parseSingleRecipient(fromRaw);
    const to = this.parseRecipientList(toRaw);
    const cc = this.parseRecipientList(ccRaw);

    const receivedAt = msg.internalDate
      ? new Date(Number(msg.internalDate))
      : new Date();

    const hasAttachments = this.hasAttachments(msg.payload);

    return {
      messageId: msg.id,
      internetMessageId,
      subject,
      from,
      to,
      cc,
      receivedAt,
      hasAttachments,
      sizeInBytes: Number(msg.sizeEstimate || 0),
      cacheKey: `${accountId}:${msg.id}`,
      completedAt: null,
    };
  }

  private extractBodyAndAttachments(
    payload: GmailMessagePayload | undefined,
    attachments: EmailAttachment[],
  ): { html: string; text: string } {
    let html = '';
    let text = '';

    const walk = (part: GmailMessagePayload | undefined): void => {
      if (!part) {
        return;
      }

      if (part.filename) {
        attachments.push({
          name: part.filename,
          contentType: part.mimeType || 'application/octet-stream',
          size: Number(part.body?.size || 0),
          contentId: part.body?.attachmentId,
        });
      }

      if (part.body?.data) {
        const decoded = this.decodeBase64Url(part.body.data);
        if (part.mimeType === 'text/html' && !html) {
          html = decoded;
        }
        if (part.mimeType === 'text/plain' && !text) {
          text = decoded;
        }
      }

      for (const child of part.parts || []) {
        walk(child);
      }
    };

    walk(payload);
    return { html, text };
  }

  private hasAttachments(payload: GmailMessagePayload | undefined): boolean {
    if (!payload) {
      return false;
    }
    if (payload.filename && payload.filename.trim().length > 0) {
      return true;
    }
    return (payload.parts || []).some((p) => this.hasAttachments(p));
  }

  private getHeader(headers: GmailHeader[], headerName: string): string | null {
    const match = headers.find((h) => h.name.toLowerCase() === headerName.toLowerCase());
    return match?.value || null;
  }

  private parseRecipientList(value: string): Array<{ name: string; address: string }> {
    if (!value) {
      return [];
    }

    return value
      .split(',')
      .map((v) => this.parseSingleRecipient(v.trim()))
      .filter((r) => Boolean(r.address));
  }

  private parseSingleRecipient(value: string): { name: string; address: string } {
    const angled = value.match(/^(.*)<(.+)>$/);
    if (angled) {
      return {
        name: angled[1].replace(/"/g, '').trim(),
        address: angled[2].trim(),
      };
    }

    const address = value.trim();
    return {
      name: '',
      address,
    };
  }

  private decodeBase64Url(data: string): string {
    const normalised = data.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4);
    return Buffer.from(padded, 'base64').toString('utf8');
  }

  private randomNonce(): string {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  private async gmailJson(
    accessToken: string,
    path: string,
    init?: RequestInit,
  ): Promise<unknown> {
    return this.fetchJson(`https://gmail.googleapis.com${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(init?.headers || {}),
      },
    });
  }

  private async fetchJson(url: string, init?: RequestInit): Promise<unknown> {
    const response = await fetch(url, init);
    const text = await response.text();
    const payload = text ? JSON.parse(text) : {};

    if (!response.ok) {
      const message = payload?.error?.message || `HTTP ${response.status}`;
      throw new Error(message);
    }

    return payload;
  }

  private assertRequiredScopes(scope: string, stage: string): void {
    const granted = this.parseScopeSet(scope);
    const hasAcceptedScope = Array.from(this.acceptedMailScopes).some((s) => granted.has(s));

    if (!hasAcceptedScope) {
      throw new Error(
        `Gmail OAuth token missing required scope for ${stage}. ` +
        `Expected one of: ${Array.from(this.acceptedMailScopes).join(', ')}. ` +
        `Granted scopes: ${scope || '(none)'}. ` +
        `In Google Cloud Console, add gmail.modify to OAuth consent screen scopes, then disconnect and reconnect the account.`
      );
    }
  }

  private parseScopeSet(scope: string): Set<string> {
    return new Set(
      (scope || '')
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    );
  }
}
