import { Component, Directive, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';
import { I18n } from '../../core/i18n/i18n';
import { Icon } from './icon';
import { errorMessage } from './form-errors';

let nextId = 0;

/** Rótulo, dica e erro de um controle, já ligados por `for` e `aria-describedby`. */
@Component({
  selector: 'tn-field',
  imports: [Icon],
  template: `
    <label [attr.for]="id">{{ label() }}</label>
    <ng-content />
    @if (error(); as message) {
      <p class="error" [id]="id + '-msg'">
        <tn-icon name="octagon-x" [size]="15" />
        {{ message }}
      </p>
    } @else if (hint()) {
      <p class="hint" [id]="id + '-msg'">{{ hint() }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      align-content: start;
      gap: 0.25rem;
      min-width: 0;
    }
    label {
      font-weight: 600;
      font-size: 0.9375rem;
    }
    .hint {
      font-size: 0.875rem;
      color: var(--ink-soft);
    }
    .error {
      display: flex;
      align-items: center;
      gap: 0.3125rem;
      font-size: 0.875rem;
      color: var(--block);
    }
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  readonly control = input<AbstractControl>();

  readonly id = `campo-${nextId++}`;
  private readonly i18n = inject(I18n);

  private readonly state = toSignal(
    toObservable(this.control).pipe(
      switchMap((control) =>
        control
          ? control.events.pipe(
              startWith(null),
              map(() => ({ errors: control.errors, touched: control.touched })),
            )
          : [null],
      ),
    ),
    { initialValue: null },
  );

  readonly error = computed(() => {
    const state = this.state();
    return state?.touched && state.errors ? errorMessage(this.i18n, state.errors) : null;
  });
  readonly describedBy = computed(() => (this.error() || this.hint() ? `${this.id}-msg` : null));
}

/** Aplica em input e select dentro de `tn-field` para herdar id e estados ARIA. */
@Directive({
  selector: '[tnInput]',
  host: {
    class: 'input',
    '[id]': 'field.id',
    '[attr.aria-describedby]': 'field.describedBy()',
    '[attr.aria-invalid]': 'field.error() ? true : null',
  },
})
export class FieldInput {
  protected readonly field = inject(Field);
}
