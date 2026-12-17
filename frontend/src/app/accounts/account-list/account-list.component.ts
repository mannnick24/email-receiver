import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { EmailAccount, EmailReceiverApiService } from '../../services/email-receiver-api.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-account-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    ButtonModule,
    TableModule,
    TagModule,
    TooltipModule,
    ConfirmDialogModule,
    ToastModule,
  ],
  providers: [ConfirmationService, MessageService],
  template: `
    <p-toast />
    <p-confirmDialog />
    <div class="p-4">
      <div class="flex align-items-center justify-content-between mb-4">
        <h2 class="m-0">Email Accounts</h2>
        <div class="flex gap-2">
          <a
            [href]="mailpitUrl"
            target="_blank"
            rel="noopener noreferrer"
            pTooltip="Open Mailpit message inspector"
          >
            <p-button label="Open Mailpit" icon="pi pi-external-link" severity="help" />
          </a>
          <a routerLink="/accounts/new">
            <p-button label="Add Account" icon="pi pi-plus" />
          </a>
        </div>
      </div>

      <p-table [value]="accounts" [loading]="loading" stripedRows>
        <ng-template pTemplate="header">
          <tr>
            <th>Email</th>
            <th>Organisation</th>
            <th>Provider</th>
            <th>Status</th>
            <th>Enabled</th>
            <th>Actions</th>
          </tr>
        </ng-template>
        <ng-template pTemplate="body" let-account>
          <tr>
            <td>{{ account.emailAddress }}</td>
            <td>{{ account.orgId }}</td>
            <td>{{ account.provider?.name }}</td>
            <td>
              <p-tag
                [value]="account.isConnected ? 'Connected' : 'Not Connected'"
                [severity]="account.isConnected ? 'success' : 'warning'"
              />
            </td>
            <td>
              <p-tag
                [value]="account.enabled ? 'Active' : 'Disabled'"
                [severity]="account.enabled ? 'info' : 'secondary'"
              />
            </td>
            <td class="flex gap-2">
              <a [routerLink]="['/accounts', account.id, 'edit']">
                <p-button
                  label="Edit"
                  icon="pi pi-pencil"
                  severity="secondary"
                  size="small"
                />
              </a>
              <p-button
                *ngIf="!account.isConnected"
                label="Connect"
                icon="pi pi-link"
                severity="secondary"
                size="small"
                (onClick)="connect(account)"
              />
              <p-button
                *ngIf="account.isConnected"
                label="Disconnect"
                icon="pi pi-times"
                severity="danger"
                size="small"
                (onClick)="disconnect(account)"
              />
              <a [routerLink]="['/emails', account.id]">
                <p-button
                  label="Inbox"
                  icon="pi pi-inbox"
                  severity="info"
                  size="small"
                  [disabled]="!account.isConnected"
                />
              </a>
            </td>
          </tr>
        </ng-template>
        <ng-template pTemplate="emptymessage">
          <tr>
            <td colspan="6">No accounts configured. <a routerLink="/accounts/new">Add one</a>.</td>
          </tr>
        </ng-template>
      </p-table>
    </div>
  `,
})
export class AccountListComponent implements OnInit {
  readonly mailpitUrl = environment.mailpitUrl;
  accounts: EmailAccount[] = [];
  loading = true;

  constructor(
    private readonly api: EmailReceiverApiService,
    private readonly confirm: ConfirmationService,
    private readonly toast: MessageService,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.api.getAccounts().subscribe({
      next: (data) => {
        this.accounts = data;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load accounts' });
      },
    });
  }

  connect(account: EmailAccount): void {
    this.api.connectAccount(account.id, account.provider?.name || 'OUTLOOK');
  }

  disconnect(account: EmailAccount): void {
    this.confirm.confirm({
      message: `Disconnect ${account.emailAddress}? Tokens will be deleted.`,
      accept: () => {
        this.api.disconnectAccount(account.id).subscribe({
          next: () => {
            this.toast.add({ severity: 'success', summary: 'Disconnected' });
            this.load();
          },
        });
      },
    });
  }
}
