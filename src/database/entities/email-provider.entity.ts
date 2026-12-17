import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export enum ProviderType {
  OUTLOOK = 'OUTLOOK',
  GMAIL = 'GMAIL',
}

@Entity('email_providers')
export class EmailProvider {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 50, unique: true })
  name!: ProviderType;

  @Column({ name: 'client_id', type: 'varchar', length: 255, nullable: true })
  clientId!: string | null;

  @Column({ name: 'tenant_id', type: 'varchar', length: 255, nullable: true })
  tenantId!: string | null;

  @Column({ name: 'auth_scopes', type: 'text', nullable: true })
  authScopes!: string | null;

  @Column({ name: 'redirect_uri', type: 'varchar', length: 500, nullable: true })
  redirectUri!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
