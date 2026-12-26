import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Api } from '../../core/api/api';
import { Session } from '../../core/auth/session';
import { I18n } from '../../core/i18n/i18n';
import type { Role } from '../../domain/models';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';

const COLORS: Record<Role, string> = { admin: 'slate', manager: 'mustard', employee: 'moss' };

@Component({
  selector: 'tn-login',
  imports: [Icon, LoadState],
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
        <h2 id="escolha">{{ t('login.choose') }}</h2>
        @if (accounts.hasValue()) {
          @for (account of featured(); track account.id) {
            <button
              type="button"
              class="profile"
              [style.--fill]="'var(--' + colors[account.role] + ')'"
              [style.--edge]="'var(--' + colors[account.role] + '-edge)'"
              [disabled]="busy()"
              (click)="enter(account.id)"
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
                <option [value]="account.id">{{ account.name }}</option>
              }
            </select>
            <button type="submit" class="btn" [disabled]="busy()">{{ t('login.enter') }}</button>
          </form>
        } @else {
          <tn-load-state [failed]="!!accounts.error()" (retry)="accounts.reload()" />
        }
        <p class="note">{{ t('login.note') }}</p>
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

  protected readonly accounts = rxResource({ stream: () => this.api.accounts() });
  protected readonly busy = signal(false);

  /** O primeiro de cada perfil vira botão; os demais ficam na lista. */
  protected readonly featured = computed(() => {
    const all = this.accounts.value() ?? [];
    return all.filter((a, i) => all.findIndex((b) => b.role === a.role) === i);
  });
  protected readonly others = computed(() =>
    (this.accounts.value() ?? []).filter((a) => !this.featured().includes(a)),
  );

  protected enter(accountId: string): void {
    this.busy.set(true);
    this.api.login(accountId).subscribe({
      next: (session) => {
        this.session.start(session);
        void this.router.navigateByUrl(this.session.home());
      },
      error: () => this.busy.set(false),
    });
  }

  protected toggleLanguage(): void {
    void this.i18n.use(this.i18n.locale() === 'pt-BR' ? 'en-US' : 'pt-BR');
  }
}
