export interface EmailReceivedEvent {
  eventType: 'EMAIL_RECEIVED';
  pollCycleId?: number;
  accountId: number;
  orgId: number;
  messageId: string;
  internetMessageId: string;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  receivedAt: string;
  cacheKey: string;
  bodyHtml?: string;
  bodyText?: string;
  hasAttachments: boolean;
  attachmentNames: string[];
}
