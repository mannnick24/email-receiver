import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailAccount } from '../database/entities/email-account.entity';
import { StoredEmail } from '../database/entities/stored-email.entity';
import { ProvidersModule } from '../providers/providers.module';
import { AuthModule } from '../auth/auth.module';
import { QueueModule } from '../queue/queue.module';
import { EmailController } from './email.controller';
import { EmailService } from './email.service';
import { EmailPollingService } from './email-polling.service';
import { EmailHeaderCache } from './email-header.cache';

@Module({
  imports: [
    TypeOrmModule.forFeature([EmailAccount, StoredEmail]),
    ProvidersModule,
    AuthModule,
    QueueModule,
  ],
  controllers: [EmailController],
  providers: [EmailService, EmailPollingService, EmailHeaderCache],
  exports: [EmailHeaderCache],
})
export class EmailModule {}
