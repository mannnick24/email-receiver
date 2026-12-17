import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface EmailAccount {
  id: number;
  orgId: number;
  emailAddress: string;
  displayName: string | null;
  providerId: number;
  provider: { id: number; name: string };
  pollFolder: string;
  archiveFolder: string;
  pollIntervalSeconds: number;
  enabled: boolean;
  isConnected: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAccountPayload {
  orgId: number;
  emailAddress: string;
  displayName?: string;
  providerId: number;
  pollFolder?: string;
  archiveFolder?: string;
  pollIntervalSeconds?: number;
}

export type UpdateAccountPayload = Partial<CreateAccountPayload>;

export interface LightweightEmailHeader {
  messageId: string;
  internetMessageId: string;
  subject: string;
  from: { name: string; address: string };
  to: Array<{ name: string; address: string }>;
  cc: Array<{ name: string; address: string }>;
  receivedAt: string;
  hasAttachments: boolean;
  sizeInBytes: number;
  cacheKey: string;
  completedAt?: string | null;
}

export interface PagedStoredEmails {
  items: LightweightEmailHeader[];
  total: number;
  page: number;
  pageSize: number;
}

export interface HydratedEmail extends LightweightEmailHeader {
  bodyHtml?: string;
  bodyText?: string;
  attachments: Array<{ name: string; contentType: string; size: number }>;
  rawHeaders: Record<string, string>;
}

export interface AccountEmailStatus {
  accountId: number;
  storedEmailCount: number;
  pollFolderName: string;
  pollFolderCount: number;
  pollFolderUnreadCount: number;
  pollFolderReadCount: number;
  archiveFolderName: string;
  archiveFolderCount: number;
}

@Injectable({ providedIn: 'root' })
export class EmailReceiverApiService {
  private readonly base = '/api';

  constructor(private readonly http: HttpClient) {}

  getAccounts(): Observable<EmailAccount[]> {
    return this.http.get<EmailAccount[]>(`${this.base}/accounts`);
  }

  getAccount(id: number): Observable<EmailAccount> {
    return this.http.get<EmailAccount>(`${this.base}/accounts/${id}`);
  }

  createAccount(payload: CreateAccountPayload): Observable<EmailAccount> {
    return this.http.post<EmailAccount>(`${this.base}/accounts`, payload);
  }

  updateAccount(id: number, payload: UpdateAccountPayload): Observable<EmailAccount> {
    return this.http.patch<EmailAccount>(`${this.base}/accounts/${id}`, payload);
  }

  deleteAccount(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/accounts/${id}`);
  }

  connectAccount(accountId: number, providerName: string): void {
    const provider = providerName.toLowerCase() === 'gmail' ? 'google' : 'outlook';
    window.location.href = `/api/auth/${provider}/login?accountId=${accountId}`;
  }

  disconnectAccount(accountId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/auth/${accountId}/tokens`);
  }

  getEmails(
    accountId: number,
    page = 1,
    pageSize = 50,
    incompleteOnly = false,
  ): Observable<PagedStoredEmails> {
    return this.http.get<PagedStoredEmails>(
      `${this.base}/emails?accountId=${accountId}&page=${page}&pageSize=${pageSize}&incompleteOnly=${incompleteOnly}`,
    );
  }

  getEmail(accountId: number, messageId: string): Observable<HydratedEmail> {
    return this.http.get<HydratedEmail>(
      `${this.base}/emails/${encodeURIComponent(messageId)}?accountId=${accountId}`,
    );
  }

  getEmailStatus(accountId: number): Observable<AccountEmailStatus> {
    return this.http.get<AccountEmailStatus>(`${this.base}/emails/status?accountId=${accountId}`);
  }

  completeEmail(accountId: number, messageId: string): Observable<void> {
    return this.http.post<void>(
      `${this.base}/emails/${encodeURIComponent(messageId)}/complete?accountId=${accountId}`,
      {},
    );
  }
}
