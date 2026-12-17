import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { EmailProvider } from './email-provider.entity';

@Entity('email_accounts')
export class EmailAccount {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'org_id', type: 'int' })
  orgId!: number;

  @Column({ name: 'email_address', type: 'varchar', length: 255 })
  emailAddress!: string;

  @Column({ name: 'display_name', type: 'varchar', length: 255, nullable: true })
  displayName!: string | null;

  @ManyToOne(() => EmailProvider, { eager: true })
  @JoinColumn({ name: 'provider_id' })
  provider!: EmailProvider;

  @Column({ name: 'provider_id', type: 'int' })
  providerId!: number;

  @Column({ name: 'poll_folder', type: 'varchar', length: 255, default: 'Inbox' })
  pollFolder!: string;

  @Column({ name: 'archive_folder', type: 'varchar', length: 255, default: 'ProcessedByCC' })
  archiveFolder!: string;

  @Column({ name: 'poll_interval_seconds', type: 'int', default: 60 })
  pollIntervalSeconds!: number;

  @Column({ name: 'enabled', type: 'tinyint', width: 1, default: 1 })
  enabled!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
