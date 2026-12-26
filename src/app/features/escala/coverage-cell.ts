import { Component, computed, inject, input } from '@angular/core';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { ShiftCoverage } from '../../domain/coverage';
import { Icon } from '../../shared/ui/icon';

/** Medidor de cobertura de um dia: escalados contra necessários, por turno. */
@Component({
  selector: 'td[tn-coverage-cell]',
  imports: [Icon],
  template: `
    @if (compact()) {
      <span class="total mono" [attr.data-state]="missing() ? 'short' : 'ok'">
        @if (missing()) {
          −{{ missing() }}
        } @else {
          <tn-icon name="check" [size]="13" />
        }
      </span>
      <span class="sr-only">{{ summary() }}</span>
    } @else {
      <ul>
        @for (line of lines(); track line.shiftId) {
          <li [attr.data-state]="line.state" [title]="line.detail">
            <span aria-hidden="true">{{ line.code }}</span>
            <span class="sr-only">{{ line.name }}</span>
            <span class="mono">{{ line.filled }}/{{ line.needed }}</span>
            @if (line.missing) {
              <span class="note">
                <tn-icon name="triangle-alert" [size]="13" />{{
                  i18n.plural('coverage.missing', line.missing)
                }}
              </span>
            } @else if (line.extra) {
              <span class="note">{{ i18n.plural('coverage.extra', line.extra) }}</span>
            }
            <span class="sr-only">{{ line.detail }}</span>
          </li>
        } @empty {
          <li class="note">{{ i18n.t('coverage.none') }}</li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      padding: 0.375rem 0.4375rem;
      border-top: 1px solid var(--line-strong);
      border-right: 1px solid var(--line);
      background: var(--board);
      vertical-align: top;
      font-size: 0.8125rem;
      line-height: 1.45;
    }
    li {
      display: flex;
      align-items: center;
      gap: 0.3125rem;
      white-space: nowrap;
    }
    li > span:first-child {
      width: 0.875rem;
      font: 800 0.8125rem/1 var(--font-title);
    }
    .note {
      display: inline-flex;
      align-items: center;
      gap: 0.1875rem;
      color: var(--ink-soft);
    }
    [data-state='short'],
    [data-state='short'] .note {
      color: var(--block);
      font-weight: 600;
    }
    .total {
      display: flex;
      justify-content: center;
      color: var(--ok);
    }
    .total[data-state='short'] {
      color: var(--block);
    }
  `,
})
export class CoverageCell {
  readonly coverage = input.required<ShiftCoverage[]>();
  readonly compact = input(false);
  protected readonly i18n = inject(I18n);
  private readonly catalog = inject(CatalogStore);

  protected readonly missing = computed(() =>
    this.coverage().reduce((total, c) => total + c.missing, 0),
  );

  protected readonly lines = computed(() =>
    this.coverage().map((c) => {
      const shift = this.catalog.shiftById().get(c.shiftId);
      const state = c.missing ? 'short' : c.extra ? 'over' : 'ok';
      const detail = c.needs
        .map(({ need, scheduled }) => {
          const post = this.catalog.postById().get(need.postId)?.name ?? '';
          return `${post} ${scheduled}/${need.quantity}`;
        })
        .join(', ');
      return { ...c, state, detail, code: shift?.code ?? '?', name: shift?.name ?? '' };
    }),
  );

  protected readonly summary = computed(() =>
    this.lines()
      .map((l) => `${l.name} ${l.filled}/${l.needed}`)
      .join(', '),
  );
}
