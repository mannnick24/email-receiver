import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { INestApplication } from '@nestjs/common';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { configuration } from '../../src/config/configuration';
import { QueueModule } from '../../src/queue/queue.module';

describe('Queue -> Mailpit integration', () => {
  let app: INestApplication;
  let sqsClient: SQSClient;
  let queueUrl: string;
  let sqsEndpoint: string;

  beforeAll(async () => {
    process.env.SQS_RECEIVER_ENABLED = 'true';
    process.env.SQS_ENDPOINT = process.env.SQS_ENDPOINT || 'http://localhost:9324';
    process.env.SQS_REGION = process.env.SQS_REGION || 'us-east-1';
    process.env.SQS_QUEUE_URL =
      process.env.SQS_QUEUE_URL || 'http://localhost:9324/000000000000/email-received';
    process.env.SQS_WAIT_TIME_SECONDS = '1';
    process.env.SQS_RECEIVE_BATCH_SIZE = '5';
    process.env.SQS_VISIBILITY_TIMEOUT_SECONDS = '10';
    process.env.MAILPIT_HOST = process.env.MAILPIT_HOST || 'localhost';
    process.env.MAILPIT_SMTP_PORT = process.env.MAILPIT_SMTP_PORT || '1025';
    process.env.MAILPIT_TO = process.env.MAILPIT_TO || 'inspector@mailpit.local';
    process.env.MAILPIT_FROM = process.env.MAILPIT_FROM || 'queue-demo@localhost';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [configuration],
        }),
        QueueModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    sqsEndpoint = process.env.SQS_ENDPOINT;
    queueUrl = process.env.SQS_QUEUE_URL;
    sqsClient = new SQSClient({
      region: process.env.SQS_REGION,
      endpoint: sqsEndpoint,
      credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    });

    const mailpitProbe = await fetch('http://localhost:8025/api/v1/messages');
    if (!mailpitProbe.ok) {
      throw new Error(
        `Mailpit API is not reachable at http://localhost:8025/api/v1/messages (status ${mailpitProbe.status})`,
      );
    }
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('consumes EMAIL_RECEIVED from queue and relays it to Mailpit', async () => {
    const marker = `queue-int-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

    await sqsClient.send(
      new SendMessageCommand({
        QueueUrl: queueUrl,
        MessageBody: JSON.stringify({
          eventType: 'EMAIL_RECEIVED',
          accountId: 1,
          orgId: 99,
          messageId: marker,
          internetMessageId: `<${marker}@local>`,
          from: 'sender@example.com',
          to: ['receiver@example.com'],
          cc: [],
          subject: marker,
          receivedAt: new Date().toISOString(),
          cacheKey: `1:${marker}`,
          bodyText: `Integration test marker: ${marker}`,
          hasAttachments: false,
          attachmentNames: [],
        }),
      }),
    );

    const delivered = await waitFor(async () => {
      const response = await fetch('http://localhost:8025/api/v1/messages');
      if (!response.ok) {
        return false;
      }

      const payload = (await response.json()) as { messages?: unknown[] };
      const messages = Array.isArray(payload.messages) ? payload.messages : [];
      return messages.some((msg) => JSON.stringify(msg).includes(marker));
    }, 30000, 1000);

    expect(delivered).toBe(true);
  });
});

async function waitFor(
  check: () => Promise<boolean>,
  timeoutMs: number,
  intervalMs: number,
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  return false;
}
