import { Component, computed, inject, input, output } from '@angular/core';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { IsoDate, Violation } from '../../domain/models';
import { Icon } from '../../shared/ui/icon';
import { ViolationText } from '../../shared/violation-text';
import type { DayView } from './board.store';

/** Pendências da escala. Cada uma leva à célula ou ao dia do problema. */
@Component({
  selector: 'tn-issues-panel',
  imports: [Icon],
  template: `
    <header>
      <h2>{{ t('issues.title') }}</h2>
      <button
        type="button"
        class="btn btn--quiet btn--icon btn--small"
        [attr.aria-label]="t('common.close')"
        (click)="closed.emit()"
      >
        <tn-icon name="x" />
      </button>
    </header>
    <div class="list">
      @for (group of groups(); track group.level) {
        <h3 [attr.data-level]="group.level">
          <tn-icon [name]="group.level === 'block' ? 'octagon-x' : 'triangle-alert'" [size]="16" />
          {{
            i18n.plural(
              group.level === 'block' ? 'issues.blocks' : 'issues.warnings',
              group.items.length
            )
          }}
        </h3>
        <ul>
          @for (issue of group.items; track issue.key) {
            <li>
              <button type="button" (click)="go.emit(issue)">
                <strong>{{ nameOf(issue) }}</strong>
                <span class="when">{{ day(issue.date) }}</span>
                <span class="what">{{ text.message(issue) }}</span>
              </button>
            </li>
          }
        </ul>
      }
      @if (gaps().length) {
        <h3 data-level="block"><tn-icon name="users" [size]="16" />{{ t('issues.coverage') }}</h3>
        <ul>
          @for (gap of gaps(); track gap.key) {
            <li>
              <button type="button" (click)="goDay.emit(gap.date)">
                <strong>{{ gap.post }}, {{ gap.shift }}</strong>
                <span class="when">{{ day(gap.date) }}</span>
                <span class="what">{{ i18n.plural('issues.gap', gap.missing) }}</span>
              </button>
            </li>
          }
        </ul>
      }
      @if (!violations().length && !gaps().length) {
        <p class="soft">{{ t('issues.none') }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      min-height: 0;
      background: var(--surface);
      border-left: 1px solid var(--line-strong);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 0.5rem 0.5rem 1rem;
      border-bottom: 1px solid var(--line);
    }
    .list {
      overflow-y: auto;
      padding: 0.75rem 0.5rem 1rem;
    }
    h2 {
      font-size: 1.0625rem;
    }
    h3 {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.25rem 0.5rem;
      font-size: 0.9375rem;
    }
    h3[data-level='block'] {
      color: var(--block);
    }
    h3[data-level='warn'] {
      color: var(--warn);
    }
    ul {
      margin-bottom: 0.875rem;
    }
    li button {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 0 0.75rem;
      width: 100%;
      padding: 0.4375rem 0.5rem;
      border: 0;
      border-radius: var(--radius);
      background: transparent;
      text-align: left;
      font-size: 0.9375rem;
      line-height: 1.35;
      cursor: pointer;
    }
    li button:hover {
      background: var(--sunken);
    }
    .when {
      font-size: 0.8125rem;
      color: var(--ink-soft);
      white-space: nowrap;
    }
    .what {
      grid-column: 1 / -1;
      font-size: 0.875rem;
    }
    p {
      padding: 0.5rem;
    }
  `,
})
export class IssuesPanel {
  readonly violations = input.required<Violation[]>();
  readonly days = input.required<DayView[]>();
  readonly go = output<Violation>();
  readonly goDay = output<IsoDate>();
  readonly closed = output();

  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly text = inject(ViolationText);
  private readonly catalog = inject(CatalogStore);

  protected readonly groups = computed(() =>
    (['block', 'warn'] as const)
      .map((level) => ({ level, items: this.violations().filter((v) => v.severity === level) }))
      .filter((group) => group.items.length > 0),
  );

  protected readonly gaps = computed(() =>
    this.days().flatMap(({ date, coverage }) =>
      coverage.flatMap((c) =>
        c.needs
          .filter(({ need, scheduled }) => scheduled < need.quantity)
          .map(({ need, scheduled }) => ({
            key: `${date}|${need.id}`,
            date,
            post: this.catalog.postById().get(need.postId)?.name ?? '',
            shift: this.catalog.shiftById().get(need.shiftId)?.name ?? '',
            missing: need.quantity - scheduled,
          })),
      ),
    ),
  );

  protected nameOf(issue: Violation): string {
    return this.catalog.employeeById().get(issue.employeeId)?.name ?? '';
  }

  protected day(date: IsoDate): string {
    return `${this.i18n.date(date, 'weekdayShort')} ${this.i18n.date(date, 'dayMonth')}`;
  }
}
