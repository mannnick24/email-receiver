import { ConfigService } from '@nestjs/config';
import { EmailHeaderCache } from '../../../src/email/email-header.cache';
import { LightweightEmailHeader } from '../../../src/providers/email-provider.interface';

const makeHeader = (
  accountId: number,
  messageId: string,
  overrides: Partial<LightweightEmailHeader> = {},
): LightweightEmailHeader => ({
  messageId,
  internetMessageId: `<${messageId}@test.com>`,
  subject: 'Test subject',
  from: { name: 'Sender', address: 'sender@test.com' },
  to: [{ name: 'Recipient', address: 'recipient@test.com' }],
  cc: [],
  receivedAt: new Date('2026-01-01T10:00:00Z'),
  hasAttachments: false,
  sizeInBytes: 1024,
  cacheKey: `${accountId}:${messageId}`,
  ...overrides,
});

const buildCache = (maxSize = 100): EmailHeaderCache => {
  const configService = {
    get: () => ({ maxSize }),
  } as unknown as ConfigService<any>;
  return new EmailHeaderCache(configService as any);
};

describe('EmailHeaderCache', () => {
  it('stores and retrieves a header by cacheKey', () => {
    const cache = buildCache();
    const header = makeHeader(1, 'msg001');
    cache.set(header);
    expect(cache.get('1:msg001')).toEqual(header);
  });

  it('returns undefined for a missing key', () => {
    const cache = buildCache();
    expect(cache.get('1:nonexistent')).toBeUndefined();
  });

  it('lists headers by accountId in reverse chronological order', () => {
    const cache = buildCache();
    cache.set(makeHeader(1, 'old', { receivedAt: new Date('2026-01-01T09:00:00Z') }));
    cache.set(makeHeader(1, 'new', { receivedAt: new Date('2026-01-01T11:00:00Z') }));
    cache.set(makeHeader(2, 'other'));

    const result = cache.listByAccountId(1);
    expect(result).toHaveLength(2);
    expect(result[0].messageId).toBe('new');
    expect(result[1].messageId).toBe('old');
  });

  it('does not return headers from a different accountId', () => {
    const cache = buildCache();
    cache.set(makeHeader(1, 'msg-a1'));
    cache.set(makeHeader(2, 'msg-a2'));
    expect(cache.listByAccountId(3)).toHaveLength(0);
  });

  it('removes a header on delete', () => {
    const cache = buildCache();
    cache.set(makeHeader(1, 'del'));
    cache.delete('1:del');
    expect(cache.get('1:del')).toBeUndefined();
  });

  it('tracks size correctly', () => {
    const cache = buildCache();
    expect(cache.size).toBe(0);
    cache.set(makeHeader(1, 'a'));
    cache.set(makeHeader(1, 'b'));
    expect(cache.size).toBe(2);
  });
});
