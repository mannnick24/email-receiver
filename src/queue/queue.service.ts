import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteMessageCommand,
  GetQueueAttributesCommand,
  ReceiveMessageCommand,
  SQSClient,
  SendMessageCommand,
} from '@aws-sdk/client-sqs';
import { AppConfig } from '../config/configuration';
import { EmailReceivedEvent } from './email-received-event';

@Injectable()
export class QueueService implements OnModuleInit {
  private readonly logger = new Logger(QueueService.name);
  private readonly client: SQSClient;
  private readonly queueUrl: string;
  private readonly receiveBatchSize: number;
  private readonly waitTimeSeconds: number;
  private readonly visibilityTimeoutSeconds: number;

  constructor(private readonly config: ConfigService<AppConfig>) {
    const sqsCfg = config.get('sqs', { infer: true })!;
    this.queueUrl = sqsCfg.queueUrl;
    this.receiveBatchSize = sqsCfg.receiveBatchSize;
    this.waitTimeSeconds = sqsCfg.waitTimeSeconds;
    this.visibilityTimeoutSeconds = sqsCfg.visibilityTimeoutSeconds;

    this.client = new SQSClient({
      region: sqsCfg.region,
      ...(sqsCfg.endpoint ? { endpoint: sqsCfg.endpoint } : {}),
      credentials: sqsCfg.endpoint
        ? { accessKeyId: 'local', secretAccessKey: 'local' }
        : undefined,
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(
        new GetQueueAttributesCommand({
          QueueUrl: this.queueUrl,
          AttributeNames: ['QueueArn'],
        }),
      );
      this.logger.log('SQS queue reachable');
    } catch {
      this.logger.warn(
        'SQS queue not reachable at startup — will retry on first publish. ' +
          'If using ElasticMQ, ensure docker-compose is running.',
      );
    }
  }

  async publish(event: EmailReceivedEvent): Promise<void> {
    const command = new SendMessageCommand({
      QueueUrl: this.queueUrl,
      MessageBody: JSON.stringify(event),
      MessageAttributes: {
        eventType: { DataType: 'String', StringValue: event.eventType },
      },
    });

    await this.client.send(command);
    this.logger.debug(
      `Published ${event.eventType} cycle=${event.pollCycleId ?? 'n/a'} messageId=${event.messageId}`,
    );
  }

  async receiveMessages(): Promise<Array<{ messageId?: string; body: string; receiptHandle: string }>> {
    const response = await this.client.send(
      new ReceiveMessageCommand({
        QueueUrl: this.queueUrl,
        MaxNumberOfMessages: this.receiveBatchSize,
        WaitTimeSeconds: this.waitTimeSeconds,
        VisibilityTimeout: this.visibilityTimeoutSeconds,
      }),
    );

    return (response.Messages || [])
      .filter((m): m is { MessageId?: string; Body: string; ReceiptHandle: string } =>
        Boolean(m.Body && m.ReceiptHandle),
      )
      .map((m) => ({
        messageId: m.MessageId,
        body: m.Body,
        receiptHandle: m.ReceiptHandle,
      }));
  }

  async deleteMessage(receiptHandle: string): Promise<void> {
    await this.client.send(
      new DeleteMessageCommand({
        QueueUrl: this.queueUrl,
        ReceiptHandle: receiptHandle,
      }),
    );
  }

  async isReachable(): Promise<boolean> {
    try {
      await this.client.send(
        new GetQueueAttributesCommand({
          QueueUrl: this.queueUrl,
          AttributeNames: ['QueueArn'],
        }),
      );
      return true;
    } catch {
      return false;
    }
  }
}
