import { Component, afterNextRender, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AccountSession } from '../../account-session';

type Mode = 'login' | 'register' | 'company' | 'recover';
@Component({
  selector: 'app-login',
  imports: [RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  protected readonly account = inject(AccountSession);
  private readonly router = inject(Router);
  protected readonly mode = signal<Mode>('login');
  protected readonly visible = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly recovery = signal('');
  protected readonly titles = {
    login: 'Bem-vindo de volta',
    register: 'Crie sua conta',
    company: 'Conta empresarial',
    recover: 'Recupere sua senha',
  };
  protected readonly actions = {
    login: 'Entrar na minha conta',
    register: 'Criar conta',
    company: 'Criar conta empresarial',
    recover: 'Redefinir senha',
  };

  constructor() {
    afterNextRender(() => {
      const status = new URLSearchParams(location.search).get('google');
      if (status)
        this.error.set(
          status === 'senha'
            ? 'Esta conta utiliza senha. Entre com seu e-mail e senha.'
            : 'A entrada com Google não foi concluída.',
        );
      void this.account
        .refresh()
        .catch(() => this.error.set('Serviço de conta indisponível. Tente novamente.'));
    });
  }
  protected switchMode(mode: Mode) {
    this.mode.set(mode);
    this.visible.set(false);
    this.error.set('');
  }
  protected async submit(event: SubmitEvent, form: HTMLFormElement) {
    event.preventDefault();
    if (this.busy() || !form.reportValidity()) return;
    const fields = Object.fromEntries(new FormData(form));
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.account.submit(
        this.mode() === 'company' ? 'register' : this.mode(),
        { ...fields, remember: fields['remember'] === 'on' },
      );
      form.reset();
      if (result.recovery) this.recovery.set(result.recovery);
      await this.account.refresh();
      if (!result.recovery) await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(
        e instanceof Error && !(e instanceof TypeError || e instanceof SyntaxError)
          ? e.message
          : 'Não foi possível acessar o servidor. Tente novamente.',
      );
    } finally {
      this.busy.set(false);
    }
  }
  protected async logout() {
    this.busy.set(true);
    try {
      await this.account.submit('logout', {});
      this.account.user.set(null);
      this.switchMode('login');
    } catch {
      this.error.set('Não foi possível encerrar a sessão. Tente novamente.');
    } finally {
      this.busy.set(false);
    }
  }
}
