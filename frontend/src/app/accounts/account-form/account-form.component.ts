import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { InputTextModule } from 'primeng/inputtext';
import { DropdownModule } from 'primeng/dropdown';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { EmailReceiverApiService } from '../../services/email-receiver-api.service';

const PROVIDERS = [
  { label: 'Microsoft Outlook (Graph API)', value: 1 },
  { label: 'Google Gmail', value: 2 },
];

@Component({
  selector: 'app-account-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    InputTextModule,
    DropdownModule,
    ButtonModule,
    CardModule,
    ToastModule,
    ConfirmDialogModule,
  ],
  providers: [ConfirmationService, MessageService],
  template: `
    <p-toast />
    <p-confirmDialog />
    <div class="p-4 max-w-3xl">
      <p-card [header]="accountId ? 'Edit Email Account' : 'Add Email Account'">
        <form [formGroup]="form" (ngSubmit)="submit()">
          <table class="w-full border-1 surface-border border-round-sm border-collapse">
            <tbody>
              <tr>
                <td class="font-medium p-3 border-bottom-1 surface-border w-3">Email Address</td>
                <td class="p-3 border-bottom-1 surface-border">
                  <input id="emailAddress" pInputText type="email" formControlName="emailAddress" class="w-full" />
                </td>
              </tr>
              <tr>
                <td class="font-medium p-3 border-bottom-1 surface-border">Organisation ID</td>
                <td class="p-3 border-bottom-1 surface-border">
                  <input id="orgId" pInputText type="number" formControlName="orgId" class="w-full" placeholder="Enter organisation ID" />
                </td>
              </tr>
              <tr>
                <td class="font-medium p-3 border-bottom-1 surface-border align-top">Provider</td>
                <td class="p-3 border-bottom-1 surface-border pb-4">
                  <p-dropdown
                    id="providerId"
                    [options]="providers"
                    formControlName="providerId"
                    optionLabel="label"
                    optionValue="value"
                    placeholder="Select provider"
                    [appendTo]="'body'"
                    panelStyleClass="provider-dropdown-panel"
                    styleClass="provider-dropdown w-full"
                  />
                </td>
              </tr>
              <tr>
                <td class="font-medium p-3 border-bottom-1 surface-border">Poll Folder</td>
                <td class="p-3 border-bottom-1 surface-border">
                  <input id="pollFolder" pInputText formControlName="pollFolder" class="w-full" />
                </td>
              </tr>
              <tr>
                <td class="font-medium p-3">Archive Folder</td>
                <td class="p-3">
                  <input id="archiveFolder" pInputText formControlName="archiveFolder" class="w-full" />
                </td>
              </tr>
            </tbody>
          </table>

          <div class="mt-4 flex gap-2">
            <p-button
              type="submit"
              [label]="accountId ? 'Update' : 'Save'"
              icon="pi pi-check"
              [disabled]="form.invalid || saving || loading"
              [loading]="saving || loading"
            />
            <p-button
              *ngIf="accountId"
              type="button"
              label="Delete Account"
              icon="pi pi-trash"
              severity="danger"
              [disabled]="saving || loading"
              (onClick)="deleteAccount()"
            />
            <p-button
              type="button"
              label="Cancel"
              severity="secondary"
              (onClick)="cancel()"
            />
          </div>
        </form>
      </p-card>
    </div>
  `,
  styles: [
    `
      :host ::ng-deep .provider-dropdown {
        background-color: var(--surface-card, #ffffff);
      }

      :host ::ng-deep .provider-dropdown .p-dropdown-label,
      :host ::ng-deep .provider-dropdown .p-select-label,
      :host ::ng-deep .provider-dropdown .p-dropdown-trigger,
      :host ::ng-deep .provider-dropdown .p-select-trigger {
        background-color: var(--surface-card, #ffffff);
      }

      :host ::ng-deep .provider-dropdown-panel {
        background-color: var(--surface-card, #ffffff);
        border: 1px solid var(--surface-border, #d1d5db);
        box-shadow: 0 8px 18px rgba(0, 0, 0, 0.15);
      }

      :host ::ng-deep .provider-dropdown-panel .p-dropdown-item,
      :host ::ng-deep .provider-dropdown-panel .p-select-option {
        background-color: var(--surface-card, #ffffff);
        color: var(--text-color, #1f2937);
      }

      :host ::ng-deep .provider-dropdown-panel .p-dropdown-item:hover,
      :host ::ng-deep .provider-dropdown-panel .p-select-option.p-focus,
      :host ::ng-deep .provider-dropdown-panel .p-select-option:hover {
        background-color: var(--surface-100, #f3f4f6);
      }
    `,
  ],
})
export class AccountFormComponent implements OnInit {
  readonly providers = PROVIDERS;
  saving = false;
  loading = false;
  accountId: number | null = null;

  form = this.fb.group({
    emailAddress: ['', [Validators.required, Validators.email]],
    orgId: [null as number | null, [Validators.required, Validators.min(1)]],
    providerId: [1, Validators.required],
    pollFolder: ['Inbox'],
    archiveFolder: ['ProcessedByCC'],
  });

  constructor(
    private readonly fb: FormBuilder,
    private readonly api: EmailReceiverApiService,
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly toast: MessageService,
    private readonly confirm: ConfirmationService,
  ) {}

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (Number.isInteger(id) && id > 0) {
      this.accountId = id;
      this.loading = true;
      this.api.getAccount(id).subscribe({
        next: (account) => {
          this.form.patchValue({
            emailAddress: account.emailAddress,
            orgId: account.orgId,
            providerId: account.providerId,
            pollFolder: account.pollFolder,
            archiveFolder: account.archiveFolder,
          });
          this.loading = false;
        },
        error: () => {
          this.loading = false;
          this.toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load account' });
          this.router.navigate(['/accounts']);
        },
      });
    }
  }

  submit(): void {
    if (this.form.invalid) return;
    this.saving = true;
    const value = this.form.getRawValue();
    const payload = {
      orgId: value.orgId!,
      emailAddress: value.emailAddress!,
      providerId: value.providerId!,
      pollFolder: value.pollFolder ?? 'Inbox',
      archiveFolder: value.archiveFolder ?? 'ProcessedByCC',
    };

    const request$ = this.accountId
      ? this.api.updateAccount(this.accountId, payload)
      : this.api.createAccount(payload);

    request$.subscribe({
      next: () => this.router.navigate(['/accounts']),
      error: () => {
        this.saving = false;
        this.toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to save account' });
      },
    });
  }

  deleteAccount(): void {
    this.confirm.confirm({
      message: 'Delete this account? All tokens and the account record will be permanently removed.',
      header: 'Delete Account',
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.api.deleteAccount(this.accountId!).subscribe({
          next: () => this.router.navigate(['/accounts']),
          error: () =>
            this.toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to delete account' }),
        });
      },
    });
  }

  cancel(): void {
    this.router.navigate(['/accounts']);
  }
}
