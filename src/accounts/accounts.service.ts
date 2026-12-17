import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailAccount } from '../database/entities/email-account.entity';
import { OAuthTokensService } from '../auth/oauth-tokens.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

export interface AccountWithStatus extends EmailAccount {
  isConnected: boolean;
}

@Injectable()
export class AccountsService {
  constructor(
    @InjectRepository(EmailAccount)
    private readonly accountRepo: Repository<EmailAccount>,
    private readonly tokensService: OAuthTokensService,
  ) {}

  async findAll(): Promise<AccountWithStatus[]> {
    const accounts = await this.accountRepo.find();
    return Promise.all(
      accounts.map(async (a) => ({
        ...a,
        isConnected: await this.tokensService.hasUsableToken(a.id),
      })),
    );
  }

  async findOne(id: number): Promise<AccountWithStatus> {
    const account = await this.accountRepo.findOne({ where: { id } });
    if (!account) {
      throw new NotFoundException(`EmailAccount not found: id=${id}`);
    }
    return { ...account, isConnected: await this.tokensService.hasUsableToken(id) };
  }

  async create(dto: CreateAccountDto): Promise<EmailAccount> {
    const account = this.accountRepo.create({
      orgId: dto.orgId,
      emailAddress: dto.emailAddress,
      displayName: dto.displayName ?? null,
      providerId: dto.providerId,
      pollFolder: dto.pollFolder ?? 'Inbox',
      archiveFolder: dto.archiveFolder ?? 'ProcessedByCC',
      pollIntervalSeconds: dto.pollIntervalSeconds ?? 60,
      enabled: true,
    });
    return this.accountRepo.save(account);
  }

  async update(id: number, dto: UpdateAccountDto): Promise<EmailAccount> {
    const account = await this.accountRepo.findOne({ where: { id } });
    if (!account) {
      throw new NotFoundException(`EmailAccount not found: id=${id}`);
    }
    Object.assign(account, dto);
    return this.accountRepo.save(account);
  }

  async remove(id: number): Promise<void> {
    const account = await this.accountRepo.findOne({ where: { id } });
    if (!account) {
      throw new NotFoundException(`EmailAccount not found: id=${id}`);
    }
    await this.tokensService.delete(id);
    await this.accountRepo.remove(account);
  }
}
