import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { map, of, switchMap } from 'rxjs';
import { Api } from '../../core/api/api';
import { Session } from '../../core/auth/session';
import { CatalogStore } from '../../core/catalog.store';
import { I18n, type MessageKey } from '../../core/i18n/i18n';
import type { Assignment, SwapRequest } from '../../domain/models';
import { checkSwap } from '../../domain/rules/engine';
import { type SwapAction, isOpen } from '../../domain/swaps';
import { addDays } from '../../domain/time';
import { LoadState } from '../../shared/ui/load-state';
import { Toasts } from '../../shared/ui/toasts';
import { SwapCard } from './swap-card';

interface Group {
  title: MessageKey;
  empty?: MessageKey;
  items: SwapRequest[];
}

@Component({
  selector: 'tn-swaps',
  imports: [LoadState, SwapCard],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>{{ t('title.swaps') }}</h1>
          <p>{{ t(isEmployee() ? 'swaps.introEmployee' : 'swaps.introManager') }}</p>
        </div>
      </div>
      @if (data.error()) {
        <tn-load-state [failed]="true" (retry)="data.reload()" />
      } @else if (data.hasValue()) {
        @for (group of groups(); track group.title) {
          @if (group.items.length || group.empty) {
            <section>
              <h2>{{ t(group.title) }}</h2>
              <div class="cards">
                @for (swap of group.items; track swap.id) {
                  <tn-swap-card
                    [swap]="swap"
                    [check]="checks().get(swap.id) ?? null"
                    [busy]="busyId() === swap.id"
                    (act)="act(swap, $event)"
                  />
                } @empty {
                  <p class="soft">{{ t(group.empty!) }}</p>
                }
              </div>
            </section>
          }
        }
      } @else {
        <tn-load-state />
      }
    </div>
  `,
  styles: `
    section {
      margin-bottom: 2rem;
    }
    h2 {
      margin-bottom: 0.75rem;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 25rem), 1fr));
      align-items: start;
      gap: 1rem;
    }
  `,
})
export class Swaps {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly catalog = inject(CatalogStore);
  private readonly toasts = inject(Toasts);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly isEmployee = computed(() => this.session.role() === 'employee');
  protected readonly busyId = signal<string | null>(null);

  /** O gestor também precisa da escala em volta das trocas, para as regras avaliarem. */
  protected readonly data = rxResource({
    stream: () =>
      this.api.swaps().pipe(
        switchMap((swaps) => {
          const dates = swaps
            .filter(isOpen)
            .flatMap((s) => [s.assignment.date, s.colleagueAssignment?.date ?? s.assignment.date])
            .sort();
          const [first] = dates;
          const last = dates.at(-1);
          if (this.isEmployee() || !first || !last) {
            return of({ swaps, assignments: [] as Assignment[] });
          }
          return this.api
            .schedule({ from: addDays(first, -14), to: addDays(last, 14) })
            .pipe(map(({ assignments }) => ({ swaps, assignments })));
        }),
      ),
  });

  protected readonly checks = computed(() => {
    const { swaps, assignments } = this.data.hasValue()
      ? this.data.value()
      : { swaps: [], assignments: [] };
    const context = this.catalog.ruleContext();
    return new Map(
      swaps
        .filter((s) => s.status === 'accepted' && !this.isEmployee())
        .map((s) => [s.id, checkSwap(context, assignments, s)]),
    );
  });

  protected readonly groups = computed<Group[]>(() => {
    const swaps = this.data.hasValue() ? [...this.data.value().swaps].reverse() : [];
    const me = this.session.user()?.employeeId;
    if (!this.isEmployee()) {
      return [
        {
          title: 'swaps.toApprove',
          empty: 'swaps.nothingToApprove',
          items: swaps.filter((s) => s.status === 'accepted'),
        },
        { title: 'swaps.waitingColleague', items: swaps.filter((s) => s.status === 'pending') },
        { title: 'swaps.resolved', items: swaps.filter((s) => !isOpen(s)) },
      ];
    }
    const toAnswer = swaps.filter(
      (s) => s.status === 'pending' && s.type === 'swap' && s.colleagueId === me,
    );
    const offers = swaps.filter(
      (s) => s.status === 'pending' && s.type === 'offer' && s.requesterId !== me,
    );
    const rest = swaps.filter((s) => !toAnswer.includes(s) && !offers.includes(s));
    return [
      { title: 'swaps.toAnswer', empty: 'swaps.nothingToAnswer', items: toAnswer },
      { title: 'swaps.offers', empty: 'swaps.noOffers', items: offers },
      { title: 'swaps.mine', empty: 'swaps.noneMine', items: rest },
    ];
  });

  protected act(swap: SwapRequest, action: SwapAction): void {
    this.busyId.set(swap.id);
    this.api.actOnSwap(swap.id, action).subscribe({
      next: (updated) => {
        this.toasts.show(this.i18n.of('swapStatus', updated.status));
        this.busyId.set(null);
        this.data.reload();
      },
      error: () => {
        // O motivo já foi avisado. Atualiza, porque o pedido pode ter mudado.
        this.busyId.set(null);
        this.data.reload();
      },
    });
  }
}
