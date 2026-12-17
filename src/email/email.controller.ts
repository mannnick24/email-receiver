import { Controller, Get, Param, ParseBoolPipe, ParseIntPipe, Post, Query } from '@nestjs/common';
import { AccountEmailStatus, EmailService, PagedStoredEmails } from './email.service';
import { HydratedEmail, LightweightEmailHeader } from '../providers/email-provider.interface';

@Controller('emails')
export class EmailController {
  constructor(private readonly emailService: EmailService) {}

  /**
   * List lightweight headers from stored email rows for an account (paged).
   * GET /emails?accountId=1&page=1&pageSize=50&incompleteOnly=true
   */
  @Get()
  listHeaders(
    @Query('accountId', ParseIntPipe) accountId: number,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
    @Query('incompleteOnly') incompleteOnlyRaw?: string,
  ): Promise<PagedStoredEmails> {
    const page = Math.max(1, parseInt(pageRaw || '1', 10));
    const pageSize = Math.min(200, Math.max(1, parseInt(pageSizeRaw || '50', 10)));
    const incompleteOnly = (incompleteOnlyRaw || 'false').toLowerCase() === 'true';
    return this.emailService.listHeaders(accountId, page, pageSize, incompleteOnly);
  }

  /**
   * Get account status counts for poll and archive folders.
   * GET /emails/status?accountId=1
   */
  @Get('status')
  getAccountStatus(
    @Query('accountId', ParseIntPipe) accountId: number,
  ): Promise<AccountEmailStatus> {
    return this.emailService.getAccountStatus(accountId);
  }

  /**
   * Mark an email as complete (mark as read, move to archive folder, set completedAt).
   * POST /emails/:messageId/complete?accountId=1
   */
  @Post(':messageId/complete')
  completeEmail(
    @Param('messageId') messageId: string,
    @Query('accountId', ParseIntPipe) accountId: number,
  ): Promise<void> {
    return this.emailService.completeEmail(accountId, messageId);
  }

  /**
   * Hydrate a full email (body + attachments metadata).
   * Checks cache first; falls back to a live Graph API fetch.
   * GET /emails/:messageId?accountId=1
   */
  @Get(':messageId')
  hydrateEmail(
    @Param('messageId') messageId: string,
    @Query('accountId', ParseIntPipe) accountId: number,
  ): Promise<HydratedEmail> {
    return this.emailService.hydrateEmail(accountId, messageId);
  }
}
