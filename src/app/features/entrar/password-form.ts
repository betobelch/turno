import { Component, inject, input, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n';
import { Field, FieldInput } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';

export interface Credentials {
  email: string;
  password: string;
}

/** Entrada com e-mail e senha, usada com o servidor real. */
@Component({
  selector: 'tn-password-form',
  imports: [Field, FieldInput, Icon, ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      <tn-field [label]="t('login.email')" [control]="form.controls.email">
        <input tnInput type="email" autocomplete="username" formControlName="email" />
      </tn-field>
      <tn-field [label]="t('login.password')" [control]="form.controls.password">
        <input tnInput type="password" autocomplete="current-password" formControlName="password" />
      </tn-field>
      <p class="refused" role="alert">
        @if (error()) {
          <tn-icon name="octagon-x" [size]="16" />{{ error() }}
        }
      </p>
      <button type="submit" class="btn btn--primary" [disabled]="busy()">
        {{ t('login.enter') }}
      </button>
    </form>
  `,
  styles: `
    form {
      display: grid;
      gap: 1rem;
    }
    .refused {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      color: var(--block);
    }
    .refused:empty {
      display: none;
    }
    .btn {
      justify-self: start;
    }
  `,
})
export class PasswordForm {
  readonly busy = input(false);
  readonly error = input('');
  readonly enter = output<Credentials>();
  protected readonly t = inject(I18n).t;

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', Validators.required],
    password: ['', Validators.required],
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.valid) this.enter.emit(this.form.getRawValue());
  }
}
