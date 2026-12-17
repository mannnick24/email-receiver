import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { AppConfig } from '../config/configuration';
import { EmailReceivedEvent } from './email-received-event';

@Injectable()
export class MailpitRelayService {
  private readonly logger = new Logger(MailpitRelayService.name);
  private readonly transporter: Transporter;
  private readonly toAddress: string;
  private readonly fromAddress: string;

  constructor(config: ConfigService<AppConfig>) {
    const mailpitCfg = config.get('mailpit', { infer: true })!;

    this.toAddress = mailpitCfg.to;
    this.fromAddress = mailpitCfg.from;
    this.transporter = createTransport({
      host: mailpitCfg.host,
      port: mailpitCfg.port,
      secure: false,
      ignoreTLS: true,
    });
  }

  async sendInspection(event: EmailReceivedEvent): Promise<void> {
    const cycleLabel = event.pollCycleId !== undefined ? `cycle ${event.pollCycleId}` : 'cycle n/a';
    const subject = `[Queue Demo][${cycleLabel}] ${event.subject}`;
    const text = [
      `Event Type: ${event.eventType}`,
      `Poll Cycle ID: ${event.pollCycleId ?? '(none)'}`,
      `Account ID: ${event.accountId}`,
      `Org ID: ${event.orgId}`,
      `Message ID: ${event.messageId}`,
      `Internet Message ID: ${event.internetMessageId}`,
      `From: ${event.from}`,
      `To: ${event.to.join(', ') || '(none)'}`,
      `CC: ${event.cc.join(', ') || '(none)'}`,
      `Received At: ${event.receivedAt}`,
      `Attachments: ${event.attachmentNames.join(', ') || '(none)'}`,
      '',
      'Body (text):',
      event.bodyText || '(no text body)',
    ].join('\n');

    const html = this.buildHtml(event);

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: this.toAddress,
      subject,
      text,
      html,
    });

    this.logger.debug(`Relayed messageId=${event.messageId} to Mailpit`);
  }

  private buildHtml(event: EmailReceivedEvent): string {
    const bodySection = event.bodyHtml
      ? event.bodyHtml
      : `<pre style="white-space: pre-wrap;">${this.escapeHtml(event.bodyText || '(no text body)')}</pre>`;

    return `
      <h2>Queued Email Event</h2>
      <table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse;">
        <tr><td><strong>Event Type</strong></td><td>${this.escapeHtml(event.eventType)}</td></tr>
        <tr><td><strong>Poll Cycle ID</strong></td><td>${event.pollCycleId ?? '(none)'}</td></tr>
        <tr><td><strong>Account ID</strong></td><td>${event.accountId}</td></tr>
        <tr><td><strong>Org ID</strong></td><td>${event.orgId}</td></tr>
        <tr><td><strong>Message ID</strong></td><td>${this.escapeHtml(event.messageId)}</td></tr>
        <tr><td><strong>Internet Message ID</strong></td><td>${this.escapeHtml(event.internetMessageId)}</td></tr>
        <tr><td><strong>From</strong></td><td>${this.escapeHtml(event.from)}</td></tr>
        <tr><td><strong>To</strong></td><td>${this.escapeHtml(event.to.join(', ') || '(none)')}</td></tr>
        <tr><td><strong>CC</strong></td><td>${this.escapeHtml(event.cc.join(', ') || '(none)')}</td></tr>
        <tr><td><strong>Received At</strong></td><td>${this.escapeHtml(event.receivedAt)}</td></tr>
        <tr><td><strong>Attachments</strong></td><td>${this.escapeHtml(event.attachmentNames.join(', ') || '(none)')}</td></tr>
      </table>
      <h3>Email Body</h3>
      ${bodySection}
    `;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}