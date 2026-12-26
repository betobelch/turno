import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { Api } from '../../core/api/api';
import { Session } from '../../core/auth/session';
import { CatalogStore } from '../../core/catalog.store';
import { Clock } from '../../core/clock';
import { I18n } from '../../core/i18n/i18n';
import type { Assignment } from '../../domain/models';
import { isOpen } from '../../domain/swaps';
import { addDays, eachDay, weekStartOf, workedMinutes } from '../../domain/time';
import { Dialogs } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';
import { Magnet } from '../../shared/ui/magnet';
import { SwapDialog, type SwapDialogData } from './swap-dialog';

const WEEKS = 4;

@Component({
  selector: 'tn-my-schedule',
  imports: [Icon, LoadState, Magnet],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>{{ t('title.mine') }}</h1>
          <p>{{ t('mine.intro') }}</p>
        </div>
      </div>
      @if (data.error()) {
        <tn-load-state [failed]="true" (retry)="data.reload()" />
      } @else if (data.hasValue()) {
        @for (week of weeks(); track week.start) {
          <section class="panel">
            <header>
              <h2>{{ t('mine.week', { day: i18n.date(week.start, 'dayMonth') }) }}</h2>
              @if (week.published) {
                <span class="mono">{{ i18n.hours(week.minutes) }}</span>
              }
            </header>
            @if (week.published) {
              <ol>
                @for (day of week.days; track day.date) {
                  <li [class.today]="day.date === today" [class.past]="day.date < today">
                    <span class="date">
                      <strong>{{ i18n.date(day.date, 'weekdayShort') }}</strong>
                      <span class="mono">{{ i18n.date(day.date, 'dayMonth') }}</span>
                    </span>
                    @if (day.shift; as shift) {
                      <tn-magnet [shift]="shift" [caption]="day.post" />
                      @if (day.swapOpen) {
                        <span class="soft">{{ t('mine.swapOpen') }}</span>
                      } @else if (day.canSwap) {
                        <button
                          type="button"
                          class="btn btn--small"
                          [attr.aria-label]="
                            t('mine.swapDay', { day: i18n.date(day.date, 'full') })
                          "
                          (click)="ask(day.assignment!)"
                        >
                          <tn-icon name="arrow-left-right" [size]="16" />{{ t('mine.swap') }}
                        </button>
                      }
                    } @else {
                      <span class="soft">{{ t('mine.dayOff') }}</span>
                    }
                  </li>
                }
              </ol>
            } @else {
              <p class="soft waiting">{{ t('mine.notPublished') }}</p>
            }
          </section>
        }
      } @else {
        <tn-load-state />
      }
    </div>
  `,
  styles: `
    .page {
      max-width: 48rem;
    }
    section {
      margin-bottom: 1.25rem;
    }
    header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--line-strong);
    }
    h2 {
      font-size: 1.0625rem;
    }
    li {
      display: grid;
      grid-template-columns: 5.5rem minmax(0, 11rem) 1fr;
      align-items: center;
      gap: 0.75rem;
      min-height: 3.5rem;
      padding: 0.25rem 1rem;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border: 0;
    }
    li .btn,
    li tn-magnet + .soft {
      justify-self: end;
    }
    .date strong {
      display: inline-block;
      width: 2.375rem;
      text-transform: capitalize;
    }
    .date .mono {
      font-size: 0.875rem;
      color: var(--ink-soft);
    }
    .today {
      box-shadow: inset 4px 0 0 var(--pen);
    }
    .today .date strong {
      color: var(--pen);
    }
    .past tn-magnet {
      opacity: 0.6;
    }
    .waiting {
      padding: 1rem;
    }
    @media (max-width: 30rem) {
      li {
        grid-template-columns: 4.5rem minmax(0, 1fr) auto;
        gap: 0.5rem;
        padding-inline: 0.75rem;
      }
      .date .mono {
        display: block;
      }
    }
  `,
})
export class MySchedule {
  private readonly api = inject(Api);
  private readonly catalog = inject(CatalogStore);
  private readonly dialogs = inject(Dialogs);
  private readonly me = inject(Session).user()?.employeeId ?? '';
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly today = inject(Clock).today();
  private readonly firstWeek = weekStartOf(this.today);

  protected readonly data = rxResource({
    stream: () =>
      forkJoin({
        schedule: this.api.schedule({
          from: this.firstWeek,
          to: addDays(this.firstWeek, WEEKS * 7 - 1),
        }),
        swaps: this.api.swaps(),
      }),
  });

  protected readonly weeks = computed(() => {
    if (!this.data.hasValue()) return [];
    const { schedule, swaps } = this.data.value();
    const own = new Map(
      schedule.assignments.filter((a) => a.employeeId === this.me).map((a) => [a.date, a]),
    );
    const inSwap = new Set(
      swaps.filter(isOpen).flatMap((s) => [s.assignment.id, s.colleagueAssignment?.id]),
    );
    return Array.from({ length: WEEKS }, (_, i) => {
      const start = addDays(this.firstWeek, i * 7);
      const status = schedule.weeks.find((w) => w.weekStart === start)?.status;
      let minutes = 0;
      const days = eachDay(start, addDays(start, 6)).map((date) => {
        const assignment = own.get(date);
        const shift = this.catalog.shiftById().get(assignment?.shiftId ?? '');
        if (shift) minutes += workedMinutes(shift);
        return {
          date,
          assignment,
          shift,
          post: this.catalog.postById().get(assignment?.postId ?? '')?.name,
          swapOpen: !!assignment && inSwap.has(assignment.id),
          canSwap: status === 'published' && date > this.today,
        };
      });
      return { start, days, minutes, published: !!status && status !== 'draft' };
    });
  });

  protected ask(assignment: Assignment): void {
    const { schedule } = this.data.value() ?? { schedule: { assignments: [], weeks: [] } };
    const open = new Set(
      schedule.weeks.filter((w) => w.status === 'published').map((w) => w.weekStart),
    );
    this.dialogs
      .open<boolean, SwapDialogData>(SwapDialog, {
        assignment,
        others: schedule.assignments.filter(
          (a) => a.employeeId !== this.me && a.date > this.today && open.has(weekStartOf(a.date)),
        ),
      })
      .subscribe((sent) => {
        if (sent) this.data.reload();
      });
  }
}
