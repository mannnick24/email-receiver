import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailAccount } from '../database/entities/email-account.entity';
import { OauthToken } from '../database/entities/oauth-token.entity';
import { ProvidersModule } from '../providers/providers.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OAuthTokensService } from './oauth-tokens.service';

@Module({
  imports: [TypeOrmModule.forFeature([EmailAccount, OauthToken]), ProvidersModule],
  controllers: [AuthController],
  providers: [AuthService, OAuthTokensService],
  exports: [OAuthTokensService],
})
export class AuthModule {}
