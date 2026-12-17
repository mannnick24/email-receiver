/**
 * Seed script for PoC — run once against a fresh database.
 * Usage: npm run seed
 *
 * Populates:
 *  - email_providers: OUTLOOK (using env-supplied Azure app credentials), GMAIL stub
 *  - email_accounts:  one test Outlook account linked to orgId 1
 */
import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { EmailProvider, ProviderType } from '../entities/email-provider.entity';
import { EmailAccount } from '../entities/email-account.entity';
import { OauthToken } from '../entities/oauth-token.entity';
import { StoredEmail } from '../entities/stored-email.entity';

dotenv.config();

const dataSource = new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3310', 10),
  database: process.env.DB_NAME || 'email_receiver',
  username: process.env.DB_USER || 'emailreceiver',
  password: process.env.DB_PASS || 'emailreceiver',
  entities: [EmailProvider, EmailAccount, OauthToken, StoredEmail],
  synchronize: true,
  charset: 'utf8mb4',
});

async function seed(): Promise<void> {
  await dataSource.initialize();

  const providerRepo = dataSource.getRepository(EmailProvider);
  const accountRepo = dataSource.getRepository(EmailAccount);

  const outlookProvider = providerRepo.create({
    name: ProviderType.OUTLOOK,
    clientId: process.env.OUTLOOK_CLIENT_ID || '',
    tenantId: process.env.OUTLOOK_TENANT_ID || 'common',
    authScopes: process.env.OUTLOOK_SCOPES || 'Mail.ReadWrite,offline_access',
    redirectUri: process.env.OUTLOOK_REDIRECT_URI || 'http://localhost:3800/auth/outlook/callback',
  });
  await providerRepo.save(outlookProvider);
  console.log(`Saved provider: ${outlookProvider.name} (id=${outlookProvider.id})`);

  const gmailProvider = providerRepo.create({
    name: ProviderType.GMAIL,
    clientId: process.env.GMAIL_CLIENT_ID || null,
    tenantId: null,
    authScopes: process.env.GMAIL_SCOPES || 'openid,email,profile,https://www.googleapis.com/auth/gmail.modify',
    redirectUri: process.env.GMAIL_REDIRECT_URI || 'http://localhost:3800/auth/google/callback',
  });
  await providerRepo.save(gmailProvider);
  console.log(`Saved provider: ${gmailProvider.name} (id=${gmailProvider.id})`);

  const testAccount = accountRepo.create({
    orgId: 1,
    emailAddress: process.env.SEED_EMAIL_ADDRESS || 'poc-test@yourdomain.com',
    displayName: 'PoC Test Account',
    providerId: outlookProvider.id,
    pollFolder: 'Inbox',
    archiveFolder: 'ProcessedByCC',
    pollIntervalSeconds: 60,
    enabled: true,
  });
  await accountRepo.save(testAccount);
  console.log(`Saved account: ${testAccount.emailAddress} (id=${testAccount.id})`);

  await dataSource.destroy();
  console.log('Seed complete.');
}

seed().catch((err) => {
  console.error('Seed failed', err);
  process.exit(1);
});
