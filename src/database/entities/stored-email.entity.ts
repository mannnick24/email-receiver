import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('stored_emails')
@Unique('uq_stored_emails_account_message', ['accountId', 'messageId'])
export class StoredEmail {
  @PrimaryGeneratedColumn()
  id!: number;

  @Index('idx_stored_emails_account_id')
  @Column({ name: 'account_id', type: 'int' })
  accountId!: number;

  @Column({ name: 'message_id', type: 'varchar', length: 1024 })
  messageId!: string;

  @Column({ name: 'internet_message_id', type: 'varchar', length: 1024, nullable: true })
  internetMessageId!: string | null;

  @Column({ name: 'subject', type: 'varchar', length: 1024 })
  subject!: string;

  @Column({ name: 'from_name', type: 'varchar', length: 255, nullable: true })
  fromName!: string | null;

  @Column({ name: 'from_address', type: 'varchar', length: 255 })
  fromAddress!: string;

  @Column({ name: 'to_recipients', type: 'text' })
  toRecipients!: string;

  @Column({ name: 'cc_recipients', type: 'text' })
  ccRecipients!: string;

  @Column({ name: 'received_at', type: 'datetime' })
  receivedAt!: Date;

  @Column({ name: 'has_attachments', type: 'tinyint', width: 1, default: 0 })
  hasAttachments!: boolean;

  @Column({ name: 'size_in_bytes', type: 'int', default: 0 })
  sizeInBytes!: number;

  @Column({ name: 'cache_key', type: 'varchar', length: 1100 })
  cacheKey!: string;

  @Column({ name: 'completed_at', type: 'datetime', nullable: true, default: null })
  completedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}