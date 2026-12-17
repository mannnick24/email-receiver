import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';
import { EmailReceivedEvent } from './email-received-event';
import { MailpitRelayService } from './mailpit-relay.service';
import { QueueService } from './queue.service';

@Injectable()
export class QueueReceiverService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueReceiverService.name);
  private readonly receiverEnabled: boolean;
  private stopped = false;

  constructor(
    private readonly queueService: QueueService,
    private readonly relayService: MailpitRelayService,
    private readonly config: ConfigService<AppConfig>,
  ) {
    const sqsCfg = this.config.get('sqs', { infer: true })!;
    this.receiverEnabled = sqsCfg.receiverEnabled;
  }

  async onModuleInit(): Promise<void> {
    if (!this.receiverEnabled) {
      this.logger.log('SQS receiver disabled. Set SQS_RECEIVER_ENABLED=true to consume queue messages.');
      return;
    }

    this.logger.log('Starting SQS receiver loop for Mailpit relay');
    void this.consumeLoop();
  }

  onModuleDestroy(): void {
    this.stopped = true;
  }

  private async consumeLoop(): Promise<void> {
    while (!this.stopped) {
      try {
        const messages = await this.queueService.receiveMessages();

        for (const message of messages) {
          await this.handleMessage(message.messageId, message.body, message.receiptHandle);
        }
      } catch (err) {
        this.logger.error('Queue receive loop failed; retrying.', err);
        await this.delay(1000);
      }
    }
  }

  private async handleMessage(
    queueMessageId: string | undefined,
    body: string,
    receiptHandle: string,
  ): Promise<void> {
    const event = this.tryParseEvent(body);

    if (!event) {
      this.logger.warn(
        `Skipping malformed queue message ${queueMessageId || '(no id)'} and deleting from queue.`,
      );
      await this.queueService.deleteMessage(receiptHandle);
      return;
    }

    if (event.eventType !== 'EMAIL_RECEIVED') {
      this.logger.warn(`Ignoring unsupported event type ${event.eventType}`);
      await this.queueService.deleteMessage(receiptHandle);
      return;
    }

    this.logger.debug(
      `Relaying queue messageId=${queueMessageId || '(no id)'} pollCycleId=${event.pollCycleId ?? 'n/a'} emailMessageId=${event.messageId}`,
    );

    await this.relayService.sendInspection(event);
    await this.queueService.deleteMessage(receiptHandle);
  }

  private tryParseEvent(body: string): EmailReceivedEvent | null {
    try {
      const parsed = JSON.parse(body) as Partial<EmailReceivedEvent>;
      if (!parsed || parsed.eventType !== 'EMAIL_RECEIVED' || !parsed.messageId) {
        return null;
      }

      return {
        ...parsed,
        to: parsed.to || [],
        cc: parsed.cc || [],
        hasAttachments: parsed.hasAttachments || false,
        attachmentNames: parsed.attachmentNames || [],
      } as EmailReceivedEvent;
    } catch {
      return null;
    }
  }

  private async delay(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}