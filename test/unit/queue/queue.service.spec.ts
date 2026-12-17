import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { QueueService } from '../../../src/queue/queue.service';
import { SQSClient, SendMessageCommand, GetQueueAttributesCommand } from '@aws-sdk/client-sqs';

jest.mock('@aws-sdk/client-sqs', () => {
  const send = jest.fn().mockResolvedValue({});
  return {
    SQSClient: jest.fn().mockImplementation(() => ({ send })),
    SendMessageCommand: jest.fn(),
    GetQueueAttributesCommand: jest.fn(),
  };
});

describe('QueueService', () => {
  let service: QueueService;
  let sqsClientSend: jest.Mock;

  beforeEach(async () => {
    (SQSClient as jest.Mock).mockClear();
    sqsClientSend = jest.fn().mockResolvedValue({});
    (SQSClient as jest.Mock).mockImplementation(() => ({ send: sqsClientSend }));

    const module = await Test.createTestingModule({
      providers: [
        QueueService,
        {
          provide: ConfigService,
          useValue: {
            get: () => ({
              endpoint: 'http://localhost:9324',
              region: 'us-east-1',
              queueUrl: 'http://localhost:9324/000000000000/email-received',
            }),
          },
        },
      ],
    }).compile();

    service = module.get(QueueService);
  });

  it('sends a message to SQS on publish', async () => {
    await service.publish({
      eventType: 'EMAIL_RECEIVED',
      accountId: 1,
      orgId: 42,
      messageId: 'msg1',
      internetMessageId: '<msg1@test.com>',
      from: 'alice@test.com',
      to: ['bob@test.com'],
      cc: [],
      subject: 'Hi',
      receivedAt: new Date().toISOString(),
      cacheKey: '1:msg1',
      hasAttachments: false,
      attachmentNames: [],
    });

    expect(sqsClientSend).toHaveBeenCalledWith(expect.any(Object));
  });

  it('isReachable returns true when SQS responds', async () => {
    sqsClientSend.mockResolvedValue({});
    expect(await service.isReachable()).toBe(true);
  });

  it('isReachable returns false when SQS throws', async () => {
    sqsClientSend.mockRejectedValue(new Error('connection refused'));
    expect(await service.isReachable()).toBe(false);
  });
});
