import { Component, computed, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { map, startWith, switchMap } from 'rxjs';
import { I18n } from '../../core/i18n/i18n';
import { errorMessage } from './form-errors';
import { Icon } from './icon';

export interface Option<T> {
  value: T;
  label: string;
}

let nextId = 0;

/** Várias escolhas em caixas de seleção, usado como um controle de formulário só. */
@Component({
  selector: 'tn-checklist',
  imports: [Icon],
  template: `
    <fieldset [attr.aria-describedby]="error() ? id : null">
      <legend>{{ legend() }}</legend>
      <div class="options">
        @for (option of options(); track option.value) {
          <label class="check">
            <input
              type="checkbox"
              [checked]="value().includes(option.value)"
              [disabled]="disabled()"
              (change)="toggle(option.value)"
              (blur)="touched()"
            />
            {{ option.label }}
          </label>
        } @empty {
          <p class="soft">{{ i18n.t('common.none') }}</p>
        }
      </div>
      @if (error(); as message) {
        <p class="error" [id]="id"><tn-icon name="octagon-x" [size]="15" />{{ message }}</p>
      }
    </fieldset>
  `,
  styles: `
    legend {
      padding: 0;
      margin-bottom: 0.25rem;
      font-weight: 600;
      font-size: 0.9375rem;
    }
    .options {
      display: flex;
      flex-wrap: wrap;
      gap: 0.125rem 1.125rem;
    }
    .error {
      display: flex;
      align-items: center;
      gap: 0.3125rem;
      margin-top: 0.25rem;
      font-size: 0.875rem;
      color: var(--block);
    }
  `,
})
export class Checklist<T extends string | number> implements ControlValueAccessor {
  readonly legend = input.required<string>();
  readonly options = input.required<readonly Option<T>[]>();

  protected readonly id = `lista-${nextId++}`;
  protected readonly i18n = inject(I18n);
  protected readonly value = signal<readonly T[]>([]);
  protected readonly disabled = signal(false);
  private readonly ngControl = inject(NgControl);
  private readonly ready = signal(false);
  private changed: (value: T[]) => void = () => undefined;
  protected touched: () => void = () => undefined;

  private readonly state = toSignal(
    toObservable(this.ready).pipe(
      switchMap((ready) => {
        const control = this.ngControl.control;
        return ready && control
          ? control.events.pipe(
              startWith(null),
              map(() => (control.touched ? control.errors : null)),
            )
          : [null];
      }),
    ),
    { initialValue: null },
  );
  protected readonly error = computed(() => {
    const errors = this.state();
    return errors ? errorMessage(this.i18n, errors) : null;
  });

  constructor() {
    this.ngControl.valueAccessor = this;
  }

  protected toggle(option: T): void {
    const chosen = this.value();
    // Mantém a ordem das opções, para o valor não depender da ordem dos cliques.
    const next = this.options()
      .map((o) => o.value)
      .filter((v) => (v === option ? !chosen.includes(v) : chosen.includes(v)));
    this.value.set(next);
    this.changed(next);
  }

  writeValue(value: readonly T[] | null): void {
    this.value.set(value ?? []);
    this.ready.set(true);
  }

  registerOnChange(fn: (value: T[]) => void): void {
    this.changed = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.touched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }
}
