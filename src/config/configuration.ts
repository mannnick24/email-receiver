export interface AppConfig {
  port: number;
  db: {
    host: string;
    port: number;
    name: string;
    user: string;
    pass: string;
    synchronize: boolean;
  };
  oauth: {
    encryptionKey: string;
  };
  outlook: {
    clientId: string;
    clientSecret: string;
    tenantId: string;
    redirectUri: string;
    scopes: string[];
    fetchLookbackDays: number;
  };
  gmail: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    scopes: string[];
    fetchLookbackDays: number;
  };
  sqs: {
    endpoint: string | undefined;
    region: string;
    queueUrl: string;
    receiverEnabled: boolean;
    receiveBatchSize: number;
    waitTimeSeconds: number;
    visibilityTimeoutSeconds: number;
  };
  mailpit: {
    host: string;
    port: number;
    from: string;
    to: string;
  };
  polling: {
    intervalMs: number;
  };
  cache: {
    maxSize: number;
  };
}

const parseScopes = (value: string): string[] => value
  .split(',')
  .map((scope) => scope.trim())
  .filter((scope) => scope.length > 0);

export const configuration = (): AppConfig => ({
  port: parseInt(process.env.PORT || '3800', 10),
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3310', 10),
    name: process.env.DB_NAME || 'email_receiver',
    user: process.env.DB_USER || 'emailreceiver',
    pass: process.env.DB_PASS || 'emailreceiver',
    synchronize: process.env.DB_SYNC === 'true',
  },
  oauth: {
    encryptionKey: process.env.OAUTH_ENCRYPTION_KEY || '',
  },
  outlook: {
    clientId: process.env.OUTLOOK_CLIENT_ID || '',
    clientSecret: process.env.OUTLOOK_CLIENT_SECRET || '',
    tenantId: process.env.OUTLOOK_TENANT_ID || 'common',
    redirectUri: process.env.OUTLOOK_REDIRECT_URI || 'http://localhost:3800/auth/outlook/callback',
    scopes: parseScopes(process.env.OUTLOOK_SCOPES || 'Mail.ReadWrite,offline_access'),
    fetchLookbackDays: parseInt(process.env.OUTLOOK_FETCH_LOOKBACK_DAYS || '7', 10),
  },
  gmail: {
    clientId: process.env.GMAIL_CLIENT_ID || '',
    clientSecret: process.env.GMAIL_CLIENT_SECRET || '',
    redirectUri: process.env.GMAIL_REDIRECT_URI || 'http://localhost:3800/auth/google/callback',
    scopes: parseScopes(
      process.env.GMAIL_SCOPES ||
      'openid,email,profile,https://www.googleapis.com/auth/gmail.modify'
    ),
    fetchLookbackDays: parseInt(process.env.GMAIL_FETCH_LOOKBACK_DAYS || '7', 10),
  },
  sqs: {
    endpoint: process.env.SQS_ENDPOINT || undefined,
    region: process.env.SQS_REGION || 'us-east-1',
    queueUrl: process.env.SQS_QUEUE_URL || 'http://localhost:9324/000000000000/email-received',
    receiverEnabled: (process.env.SQS_RECEIVER_ENABLED || 'false') === 'true',
    receiveBatchSize: parseInt(process.env.SQS_RECEIVE_BATCH_SIZE || '5', 10),
    waitTimeSeconds: parseInt(process.env.SQS_WAIT_TIME_SECONDS || '20', 10),
    visibilityTimeoutSeconds: parseInt(process.env.SQS_VISIBILITY_TIMEOUT_SECONDS || '60', 10),
  },
  mailpit: {
    host: process.env.MAILPIT_HOST || 'localhost',
    port: parseInt(process.env.MAILPIT_SMTP_PORT || '1025', 10),
    from: process.env.MAILPIT_FROM || 'queue-demo@localhost',
    to: process.env.MAILPIT_TO || 'inspector@mailpit.local',
  },
  polling: {
    intervalMs: parseInt(process.env.POLL_INTERVAL_MS || '60000', 10),
  },
  cache: {
    maxSize: parseInt(process.env.EMAIL_HEADER_CACHE_MAX || '10000', 10),
  },
});
