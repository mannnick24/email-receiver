import { Component, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import {
  AccountEmailStatus,
  LightweightEmailHeader,
  EmailReceiverApiService,
  PagedStoredEmails,
} from '../../services/email-receiver-api.service';

@Component({
  selector: 'app-email-list',
  standalone: true,
  imports: [CommonModule, RouterModule, TableModule, TagModule, ButtonModule, CardModule, DatePipe],
  template: `
    <div class="p-4">
      <div class="flex align-items-center justify-content-between mb-4">
        <h2 class="m-0">Stored Emails — account {{ accountId }}</h2>
        <p-button label="Back" icon="pi pi-arrow-left" severity="secondary" (onClick)="back()" />
      </div>

      <p-card styleClass="mb-4">
        <div class="flex flex-wrap gap-3 align-items-center">
          <div>
            <div class="text-sm text-color-secondary">Poll Folder</div>
            <div class="font-semibold">{{ status?.pollFolderName || 'Inbox' }}: {{ status?.pollFolderCount ?? 0 }}</div>
            <div class="text-sm text-color-secondary">
              Read {{ status?.pollFolderReadCount ?? 0 }} · Unread {{ status?.pollFolderUnreadCount ?? 0 }}
            </div>
          </div>
          <div>
            <div class="text-sm text-color-secondary">Archive Folder</div>
            <div class="font-semibold">{{ status?.archiveFolderName || 'Archive' }}: {{ status?.archiveFolderCount ?? 0 }}</div>
          </div>
          <div>
            <div class="text-sm text-color-secondary">Stored Emails</div>
            <div class="font-semibold">{{ status?.storedEmailCount ?? total }}</div>
          </div>
        </div>
      </p-card>

      <div class="mb-3 flex gap-2">
        <p-button
          label="Incomplete"
          [outlined]="!incompleteOnly"
          [severity]="incompleteOnly ? 'primary' : 'secondary'"
          (onClick)="setIncompleteOnly(true)"
        />
        <p-button
          label="All"
          [outlined]="incompleteOnly"
          [severity]="!incompleteOnly ? 'primary' : 'secondary'"
          (onClick)="setIncompleteOnly(false)"
        />
      </div>

      <p-table
        [value]="emails"
        [loading]="loading"
        stripedRows
        [rows]="pageSize"
        [first]="(page - 1) * pageSize"
        [totalRecords]="total"
        [paginator]="true"
        [lazy]="true"
        (onPage)="onPage($event)"
      >
        <ng-template pTemplate="header">
          <tr>
            <th>From</th>
            <th>Subject</th>
            <th>Received</th>
            <th>Status</th>
            <th>Attachments</th>
            <th></th>
          </tr>
        </ng-template>
        <ng-template pTemplate="body" let-email>
          <tr
            class="cursor-pointer"
            [ngClass]="{ 'text-color-secondary': !!email.completedAt }"
            (click)="read(email)"
          >
            <td>{{ email.from.name || email.from.address }}</td>
            <td>{{ email.subject }}</td>
            <td>{{ email.receivedAt | date:'short' }}</td>
            <td>
              <p-tag
                [value]="email.completedAt ? 'Completed' : 'Incomplete'"
                [severity]="email.completedAt ? 'secondary' : 'warning'"
              />
            </td>
            <td>
              <p-tag *ngIf="email.hasAttachments" value="📎" severity="secondary" />
            </td>
            <td>
              <p-button icon="pi pi-eye" size="small" severity="info" (onClick)="read(email); $event.stopPropagation()" />
            </td>
          </tr>
        </ng-template>
        <ng-template pTemplate="emptymessage">
          <tr>
            <td colspan="6">No stored emails found.</td>
          </tr>
        </ng-template>
      </p-table>
    </div>
  `,
})
export class EmailListComponent implements OnInit {
  emails: LightweightEmailHeader[] = [];
  status: AccountEmailStatus | null = null;
  loading = true;
  accountId!: number;
  page = 1;
  pageSize = 50;
  total = 0;
  incompleteOnly = true;

  constructor(
    private readonly api: EmailReceiverApiService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
  ) {}

  ngOnInit(): void {
    this.accountId = Number(this.route.snapshot.paramMap.get('accountId'));
    this.loadStatus();
    this.loadEmails();
  }

  setIncompleteOnly(value: boolean): void {
    if (this.incompleteOnly === value) {
      return;
    }

    this.incompleteOnly = value;
    this.page = 1;
    this.loadEmails();
  }

  onPage(event: { first: number; rows: number }): void {
    this.pageSize = event.rows;
    this.page = Math.floor(event.first / event.rows) + 1;
    this.loadEmails();
  }

  read(email: LightweightEmailHeader): void {
    this.router.navigate(['/emails', this.accountId, 'read', email.messageId]);
  }

  back(): void {
    this.router.navigate(['/accounts']);
  }

  private loadStatus(): void {
    this.api.getEmailStatus(this.accountId).subscribe({
      next: (status) => {
        this.status = status;
      },
      error: () => {
        this.status = null;
      },
    });
  }

  private loadEmails(): void {
    this.loading = true;
    this.api.getEmails(this.accountId, this.page, this.pageSize, this.incompleteOnly).subscribe({
      next: (data: PagedStoredEmails) => {
        this.emails = data.items;
        this.total = data.total;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }
}
