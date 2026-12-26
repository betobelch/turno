import { Component, computed, inject, input, output } from '@angular/core';
import { Session } from '../../core/auth/session';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Assignment, SwapRequest } from '../../domain/models';
import type { ChangeCheck } from '../../domain/rules/engine';
import { type SwapAction, swapActions } from '../../domain/swaps';
import { Icon } from '../../shared/ui/icon';
import { Magnet } from '../../shared/ui/magnet';
import { ViolationText } from '../../shared/violation-text';

/** Um pedido de troca: quem entrega o quê a quem, a situação e o que dá para fazer. */
@Component({
  selector: 'tn-swap-card',
  imports: [Icon, Magnet],
  template: `
    <div class="sides">
      @for (side of sides(); track side.name) {
        <div class="side">
          <strong>{{ side.name }}</strong>
          @if (side.assignment; as assignment) {
            <span class="soft">{{ t('swaps.gives', { day: day(assignment.date) }) }}</span>
            @if (catalog.shiftById().get(assignment.shiftId); as shift) {
              <tn-magnet
                [shift]="shift"
                [caption]="catalog.postById().get(assignment.postId)?.name"
              />
            }
          } @else {
            <span class="soft">{{ t('swaps.takes') }}</span>
          }
        </div>
        @if ($first) {
          <tn-icon class="arrow" name="arrow-left-right" />
        }
      }
    </div>

    <div class="foot">
      <p class="status" [attr.data-status]="swap().status">
        {{ i18n.of('swapStatus', swap().status) }}
      </p>
      @if (actions().includes('approve') && check(); as result) {
        <ul class="verdicts">
          @for (violation of result.violations; track violation.key) {
            <li [attr.data-level]="violation.severity">
              <tn-icon
                [name]="violation.severity === 'block' ? 'octagon-x' : 'triangle-alert'"
                [size]="16"
              />
              <span>{{ nameOf(violation.employeeId) }}: {{ text.message(violation) }}</span>
            </li>
          } @empty {
            <li data-level="ok">
              <tn-icon name="badge-check" [size]="16" />{{ t('swaps.rulesOk') }}
            </li>
          }
        </ul>
      }
      @if (actions().length) {
        <div class="actions">
          @for (action of actions(); track action) {
            <button
              type="button"
              class="btn"
              [class.btn--primary]="action === 'accept' || action === 'approve'"
              [disabled]="busy() || (action === 'approve' && !check()?.allowed)"
              (click)="act.emit(action)"
            >
              {{ i18n.of('swapAction', action) }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
    }
    .sides {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 0.75rem;
    }
    .side {
      display: grid;
      align-content: start;
      gap: 0.125rem;
      height: 100%;
    }
    .side .soft {
      font-size: 0.9375rem;
    }
    tn-magnet {
      margin-top: 0.25rem;
      max-width: 9.5rem;
    }
    .arrow {
      color: var(--ink-soft);
    }
    .foot {
      display: grid;
      gap: 0.625rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--line);
    }
    .status {
      font-weight: 600;
      font-size: 0.9375rem;
    }
    .status[data-status='approved'] {
      color: var(--ok);
    }
    .status[data-status='rejected'],
    .status[data-status='declined'] {
      color: var(--block);
    }
    .verdicts li {
      display: flex;
      gap: 0.375rem;
      font-size: 0.9375rem;
      line-height: 1.4;
    }
    .verdicts tn-icon {
      margin-top: 0.125rem;
    }
    [data-level='block'] {
      color: var(--block);
    }
    [data-level='warn'] {
      color: var(--warn);
    }
    [data-level='ok'] {
      color: var(--ok);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
  `,
})
export class SwapCard {
  readonly swap = input.required<SwapRequest>();
  /** Parecer do motor de regras, calculado por quem tem a escala. */
  readonly check = input<ChangeCheck | null>(null);
  readonly busy = input(false);
  readonly act = output<SwapAction>();

  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly catalog = inject(CatalogStore);
  protected readonly text = inject(ViolationText);
  private readonly session = inject(Session);

  protected readonly sides = computed<{ name: string; assignment: Assignment | null }[]>(() => {
    const swap = this.swap();
    return [
      { name: this.nameOf(swap.requesterId), assignment: swap.assignment },
      {
        name: swap.colleagueId ? this.nameOf(swap.colleagueId) : this.t('swaps.anyone'),
        assignment: swap.colleagueAssignment,
      },
    ];
  });

  protected readonly actions = computed(() => {
    const user = this.session.user();
    const sectorId = this.catalog.employeeById().get(this.swap().requesterId)?.sectorId;
    return user ? swapActions(this.swap(), user, sectorId) : [];
  });

  protected nameOf(id: string): string {
    return this.catalog.employeeById().get(id)?.name ?? '';
  }

  protected day(date: string): string {
    return `${this.i18n.date(date, 'weekdayShort')} ${this.i18n.date(date, 'dayMonth')}`;
  }
}
