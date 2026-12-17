import { Component, OnInit, SecurityContext } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DividerModule } from 'primeng/divider';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { HydratedEmail, EmailReceiverApiService } from '../../services/email-receiver-api.service';

@Component({
  selector: 'app-email-reader',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ButtonModule,
    CardModule,
    DividerModule,
    ProgressSpinnerModule,
  ],
  template: `
    <div class="p-4">
      <div class="mb-3 flex gap-2">
        <p-button label="Back" icon="pi pi-arrow-left" severity="secondary" (onClick)="back()" />
        <p-button
          label="Complete"
          icon="pi pi-check"
          severity="success"
          [loading]="completing"
          [disabled]="loading || !email"
          (onClick)="complete()"
        />
      </div>

      @if (loading) {
        <div class="flex justify-content-center mt-6">
          <p-progressSpinner />
        </div>
      } @else if (email) {
        <p-card>
          <ng-template pTemplate="header">
            <div class="p-4 pb-0">
              <h2 class="m-0">{{ email.subject }}</h2>
            </div>
          </ng-template>

          <div class="text-sm text-color-secondary mb-1">
            <strong>From:</strong> {{ email.from.name }} &lt;{{ email.from.address }}&gt;
          </div>
          <div class="text-sm text-color-secondary mb-1">
            <strong>To:</strong> {{ email.to | json }}
          </div>
          <div class="text-sm text-color-secondary mb-2">
            <strong>Received:</strong> {{ email.receivedAt | date:'medium' }}
          </div>

          @if (email.attachments.length > 0) {
            <div class="mb-2 text-sm">
              <strong>Attachments:</strong>
              <span *ngFor="let a of email.attachments" class="ml-2 surface-100 border-round px-2 py-1">
                {{ a.name }} ({{ (a.size / 1024).toFixed(1) }} KB)
              </span>
            </div>
          }

          <p-divider />

          <!-- Render HTML body in a sandboxed iframe to prevent XSS -->
          @if (safeBodyUrl) {
            <iframe
              [src]="safeBodyUrl"
              class="w-full border-none"
              style="min-height: 500px;"
              sandbox="allow-same-origin"
              title="Email body"
            ></iframe>
          } @else {
            <pre class="white-space-pre-wrap">{{ email.bodyText }}</pre>
          }
        </p-card>
      } @else {
        <p>Email not found.</p>
      }
    </div>
  `,
})
export class EmailReaderComponent implements OnInit {
  email: HydratedEmail | null = null;
  safeBodyUrl: SafeResourceUrl | null = null;
  loading = true;
  completing = false;
  accountId!: number;
  messageId!: string;

  constructor(
    private readonly api: EmailReceiverApiService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly sanitizer: DomSanitizer,
  ) {}

  ngOnInit(): void {
    this.accountId = Number(this.route.snapshot.paramMap.get('accountId'));
    this.messageId = this.route.snapshot.paramMap.get('messageId')!;

    this.api.getEmail(this.accountId, this.messageId).subscribe({
      next: (data) => {
        this.email = data;
        if (data.bodyHtml) {
          const blob = new Blob([data.bodyHtml], { type: 'text/html' });
          const url = URL.createObjectURL(blob);
          this.safeBodyUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
        }
        this.loading = false;
      },
      error: () => (this.loading = false),
    });
  }

  complete(): void {
    if (this.completing) {
      return;
    }

    this.completing = true;
    this.api.completeEmail(this.accountId, this.messageId).subscribe({
      next: () => {
        this.completing = false;
        this.back();
      },
      error: () => {
        this.completing = false;
      },
    });
  }

  back(): void {
    const accountId = this.route.snapshot.paramMap.get('accountId');
    this.router.navigate(['/emails', accountId]);
  }
}
