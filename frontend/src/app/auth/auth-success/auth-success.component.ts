import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-auth-success',
  standalone: true,
  imports: [CommonModule, ButtonModule],
  template: `
    <div class="flex flex-column align-items-center justify-content-center mt-8">
      <i class="pi pi-check-circle text-green-500" style="font-size: 4rem"></i>
      <h2>Account Connected</h2>
      <p class="text-color-secondary">Email account {{ accountId }} is now linked and will be polled automatically.</p>
      <p-button label="Back to Accounts" icon="pi pi-list" (onClick)="goHome()" />
    </div>
  `,
})
export class AuthSuccessComponent implements OnInit {
  accountId: string | null = null;

  constructor(private readonly route: ActivatedRoute, private readonly router: Router) {}

  ngOnInit(): void {
    this.accountId = this.route.snapshot.queryParamMap.get('accountId');
  }

  goHome(): void {
    this.router.navigate(['/accounts']);
  }
}
