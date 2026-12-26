import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Api } from '../../core/api/api';
import { Session } from '../../core/auth/session';
import { errorText } from '../../core/http/interceptors';
import { I18n } from '../../core/i18n/i18n';
import { DEMO_PASSWORD } from '../../core/mock/demo';
import type { Role } from '../../domain/models';
import { environment } from '../../../environments/environment';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';
import { PasswordForm } from './password-form';

const COLORS: Record<Role, string> = { admin: 'slate', manager: 'mustard', employee: 'moss' };

@Component({
  selector: 'tn-login',
  imports: [Icon, LoadState, PasswordForm],
  template: `
    <main>
      <div class="intro">
        <p class="brand">Turno</p>
        <h1>{{ t('login.heading') }}</h1>
        <p class="lead">{{ t('login.lead') }}</p>
        <button type="button" class="btn btn--quiet btn--small" (click)="toggleLanguage()">
          <tn-icon name="languages" [size]="16" />{{ t('nav.language') }}
        </button>
      </div>

      <section class="board" aria-labelledby="escolha">
        <h2 id="escolha">{{ t(simulated ? 'login.choose' : 'login.signIn') }}</h2>
        @if (!simulated) {
          <tn-password-form
            [busy]="busy()"
            [error]="refused()"
            (enter)="enter($event.email, $event.password)"
          />
        } @else if (accounts.hasValue()) {
          @for (account of featured(); track account.id) {
            <button
              type="button"
              class="profile"
              [style.--fill]="'var(--' + colors[account.role] + ')'"
              [style.--edge]="'var(--' + colors[account.role] + '-edge)'"
              [disabled]="busy()"
              (click)="enter(account.email)"
            >
              <strong>{{ i18n.of('role', account.role) }}</strong>
              <span>{{ account.name }}</span>
              <span class="what">{{
                i18n.of('login', account.role, { sector: account.sectorName ?? '' })
              }}</span>
            </button>
          }
          <form class="other" (submit)="$event.preventDefault(); enter(other.value)">
            <label for="outro">{{ t('login.other') }}</label>
            <select #other id="outro" class="input">
              @for (account of others(); track account.id) {
                <option [value]="account.email">{{ account.name }}</option>
              }
            </select>
            <button type="submit" class="btn" [disabled]="busy()">{{ t('login.enter') }}</button>
          </form>
        } @else {
          <tn-load-state [failed]="!!accounts.error()" (retry)="accounts.reload()" />
        }
        @if (simulated) {
          <p class="note">{{ t('login.note') }}</p>
        }
      </section>
    </main>
  `,
  styleUrl: './login.scss',
})
export class Login {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly colors = COLORS;
  protected readonly simulated = environment.useMockApi;

  protected readonly accounts = rxResource({
    params: () => (this.simulated ? true : undefined),
    stream: () => this.api.accounts(),
  });
  protected readonly busy = signal(false);
  protected readonly refused = signal('');

  /** O primeiro de cada perfil vira botão; os demais ficam na lista. */
  protected readonly featured = computed(() => {
    const all = this.accounts.value() ?? [];
    return all.filter((a, i) => all.findIndex((b) => b.role === a.role) === i);
  });
  protected readonly others = computed(() =>
    (this.accounts.value() ?? []).filter((a) => !this.featured().includes(a)),
  );

  protected enter(email: string, password = DEMO_PASSWORD): void {
    this.busy.set(true);
    this.refused.set('');
    this.api.login(email, password).subscribe({
      next: (session) => {
        this.session.start(session);
        void this.router.navigateByUrl(this.session.home());
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.refused.set(errorText(this.i18n, error));
      },
    });
  }

  protected toggleLanguage(): void {
    void this.i18n.use(this.i18n.locale() === 'pt-BR' ? 'en-US' : 'pt-BR');
  }
}
