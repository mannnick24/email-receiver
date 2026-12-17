import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'accounts', pathMatch: 'full' },
  {
    path: 'accounts',
    loadComponent: () =>
      import('./accounts/account-list/account-list.component').then(
        (m) => m.AccountListComponent,
      ),
  },
  {
    path: 'accounts/new',
    loadComponent: () =>
      import('./accounts/account-form/account-form.component').then(
        (m) => m.AccountFormComponent,
      ),
  },
  {
    path: 'accounts/:id/edit',
    loadComponent: () =>
      import('./accounts/account-form/account-form.component').then(
        (m) => m.AccountFormComponent,
      ),
  },
  {
    path: 'emails/:accountId',
    loadComponent: () =>
      import('./emails/email-list/email-list.component').then(
        (m) => m.EmailListComponent,
      ),
  },
  {
    path: 'emails/:accountId/read/:messageId',
    loadComponent: () =>
      import('./emails/email-reader/email-reader.component').then(
        (m) => m.EmailReaderComponent,
      ),
  },
  {
    path: 'auth-success',
    loadComponent: () =>
      import('./auth/auth-success/auth-success.component').then(
        (m) => m.AuthSuccessComponent,
      ),
  },
];
