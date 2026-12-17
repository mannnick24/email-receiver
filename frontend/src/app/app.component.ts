import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  template: `
    <nav class="surface-100 px-4 py-3 flex align-items-center gap-4 mb-2">
      <span class="font-bold text-lg">CC Email Receiver</span>
      <a routerLink="/accounts" class="no-underline text-color">Accounts</a>
    </nav>
    <router-outlet />
  `,
})
export class AppComponent {}
