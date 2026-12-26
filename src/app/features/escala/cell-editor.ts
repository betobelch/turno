import { A11yModule } from '@angular/cdk/a11y';
import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Id } from '../../domain/models';
import { Icon } from '../../shared/ui/icon';
import { Magnet } from '../../shared/ui/magnet';
import { ViolationText } from '../../shared/violation-text';
import { BoardStore, type CellView, type Held } from './board.store';

/** Alternativa a arrastar: escolher o turno da célula em uma lista, já com o parecer das regras. */
@Component({
  selector: 'tn-cell-editor',
  imports: [A11yModule, Icon, Magnet],
  template: `
    <div
      class="box"
      role="dialog"
      aria-labelledby="celula-titulo"
      cdkTrapFocus
      cdkTrapFocusAutoCapture
    >
      <h2 id="celula-titulo">
        {{ person()?.name }}
        <small>{{ i18n.date(cell().date, 'full') }}</small>
      </h2>
      @for (violation of cell().violations; track violation.key) {
        <p class="issue" [attr.data-level]="violation.severity">
          <tn-icon
            [name]="violation.severity === 'block' ? 'octagon-x' : 'triangle-alert'"
            [size]="16"
          />{{ text.message(violation) }}
        </p>
      }
      <label for="celula-posto">{{ t('board.post') }}</label>
      <select
        id="celula-posto"
        class="input"
        [value]="postId()"
        (change)="postId.set($any($event.target).value)"
      >
        @for (post of posts(); track post.id) {
          <option [value]="post.id" [selected]="post.id === postId()">{{ post.name }}</option>
        }
      </select>
      <ul>
        @for (option of options(); track option.shift.id) {
          <li>
            <button
              type="button"
              [disabled]="!option.check?.allowed"
              [attr.aria-pressed]="option.current"
              (click)="choose.emit(option.held)"
            >
              <tn-magnet [shift]="option.shift" />
              <span>
                {{ option.shift.name }}
                @if (option.reason) {
                  <small [attr.data-level]="option.check?.allowed ? 'warn' : 'block'">{{
                    option.reason
                  }}</small>
                }
              </span>
              @if (option.current) {
                <tn-icon name="check" />
              }
            </button>
          </li>
        }
      </ul>
      @if (cell().items.length) {
        <button type="button" class="btn btn--danger btn--small" (click)="remove.emit()">
          <tn-icon name="trash-2" [size]="16" />{{ t('board.removeShift') }}
        </button>
      }
    </div>
  `,
  styles: `
    .box {
      display: grid;
      gap: 0.5rem;
      width: min(21rem, calc(100vw - 1rem));
      max-height: min(34rem, calc(100dvh - 1rem));
      overflow-y: auto;
      padding: 0.875rem;
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-lg);
      animation: rise var(--fast) var(--ease);
    }
    h2 {
      font-size: 1.0625rem;
    }
    h2 small {
      display: block;
      font: 400 0.875rem/1.4 var(--font-ui);
      color: var(--ink-soft);
    }
    label {
      font-weight: 600;
      font-size: 0.875rem;
    }
    .issue {
      display: flex;
      gap: 0.375rem;
      font-size: 0.875rem;
      line-height: 1.35;
    }
    .issue tn-icon {
      margin-top: 0.0625rem;
    }
    [data-level='block'] {
      color: var(--block);
    }
    [data-level='warn'] {
      color: var(--warn);
    }
    li button {
      display: grid;
      grid-template-columns: 7.25rem 1fr auto;
      align-items: center;
      gap: 0.625rem;
      width: 100%;
      padding: 0.25rem;
      border: 0;
      border-radius: var(--radius);
      background: transparent;
      text-align: left;
      line-height: 1.3;
      cursor: pointer;
    }
    li button:hover:not(:disabled) {
      background: var(--sunken);
    }
    li button:disabled {
      cursor: not-allowed;
    }
    li button:disabled tn-magnet {
      filter: grayscale(0.7);
    }
    li small {
      display: block;
      font-size: 0.8125rem;
    }
  `,
})
export class CellEditor {
  readonly cell = input.required<CellView>();
  readonly choose = output<Held>();
  readonly remove = output();

  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly text = inject(ViolationText);
  private readonly catalog = inject(CatalogStore);
  private readonly store = inject(BoardStore);

  protected readonly person = computed(() =>
    this.catalog.employeeById().get(this.cell().employeeId),
  );
  protected readonly posts = computed(() =>
    this.catalog.posts().filter((p) => p.sectorId === this.person()?.sectorId),
  );
  protected readonly postId = linkedSignal<Id>(
    () => this.cell().items[0]?.assignment.postId ?? this.person()?.defaultPostId ?? '',
  );

  protected readonly options = computed(() => {
    const { employeeId, date, items } = this.cell();
    const existing = items[0]?.assignment ?? null;
    return this.catalog.shifts().map((shift) => {
      const held: Held = {
        shiftId: shift.id,
        postId: this.postId(),
        origin: existing,
        copy: false,
      };
      const check = this.store.check(held, employeeId, date);
      const worst = check?.violations.find((v) => v.severity === 'block') ?? check?.violations[0];
      return {
        shift,
        held,
        check,
        reason: worst ? this.text.message(worst) : '',
        current: existing?.shiftId === shift.id && existing.postId === this.postId(),
      };
    });
  });
}
