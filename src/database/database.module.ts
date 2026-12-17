import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfig } from '../config/configuration';
import { EmailAccount } from './entities/email-account.entity';
import { EmailProvider } from './entities/email-provider.entity';
import { OauthToken } from './entities/oauth-token.entity';
import { StoredEmail } from './entities/stored-email.entity';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: (config: ConfigService<AppConfig>) => {
        const db = config.get('db', { infer: true })!;
        return {
          type: 'mysql',
          host: db.host,
          port: db.port,
          database: db.name,
          username: db.user,
          password: db.pass,
          entities: [EmailProvider, EmailAccount, OauthToken, StoredEmail],
          synchronize: db.synchronize,
          charset: 'utf8mb4',
        };
      },
      inject: [ConfigService],
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
