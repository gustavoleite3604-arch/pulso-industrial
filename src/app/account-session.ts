import { Injectable, signal } from '@angular/core';

interface Account {
  email: string;
  company: string | null;
}
@Injectable({ providedIn: 'root' })
export class AccountSession {
  readonly user = signal<Account | null>(null);
  readonly google = signal(false);

  async refresh(): Promise<void> {
    const response = await fetch('/api/auth/session', { cache: 'no-store' });
    if (!response.ok) throw new Error('Serviço de conta indisponível.');
    const data = await response.json();
    this.user.set(data.user);
    this.google.set(data.google === true);
  }

  async submit(action: string, fields: Record<string, unknown>): Promise<{ recovery?: string }> {
    const response = await fetch('/api/auth/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível concluir. Tente novamente.');
    return data;
  }
}
