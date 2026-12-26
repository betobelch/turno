import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Api } from '../../core/api/api';
import { Session } from '../../core/auth/session';
import { CatalogStore } from '../../core/catalog.store';
import { Clock } from '../../core/clock';
import { I18n } from '../../core/i18n/i18n';
import { addDays, eachDay, weekStartOf } from '../../domain/time';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';

/** A escala da semana em folha A4 deitada, para pendurar na parede. Um quadro por setor. */
@Component({
  selector: 'tn-print-board',
  imports: [Icon, LoadState],
  template: `
    <div class="sheet">
      <div class="bar">
        <button type="button" class="btn" (click)="back()">
          <tn-icon name="chevron-left" />{{ t('print.back') }}
        </button>
        <button type="button" class="btn btn--primary" (click)="print()">
          <tn-icon name="printer" />{{ t('print.print') }}
        </button>
      </div>
      @if (schedule.error()) {
        <tn-load-state [failed]="true" (retry)="schedule.reload()" />
      } @else if (schedule.hasValue()) {
        @for (board of boards(); track board.sector.id) {
          <section>
            <header>
              <h1>{{ board.sector.name }}, {{ board.unit }}</h1>
              <p>
                {{ i18n.date(week(), 'dayMonth') }} – {{ i18n.date(days()[6]!, 'medium') }},
                {{ i18n.of('status', board.status) }}
              </p>
            </header>
            <table>
              <thead>
                <tr>
                  <th scope="col">{{ t('employees.name') }}</th>
                  @for (day of days(); track day) {
                    <th scope="col">
                      {{ i18n.date(day, 'weekdayShort') }}
                      <span class="mono">{{ i18n.date(day, 'dayMonth') }}</span>
                    </th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of board.rows; track row.id) {
                  <tr>
                    <th scope="row">
                      {{ row.name }}<br /><small>{{ row.role }}</small>
                    </th>
                    @for (cell of row.cells; track cell.date) {
                      <td>
                        @if (cell.shift; as shift) {
                          <div [style.--edge]="'var(--' + shift.color + '-edge)'">
                            <b>{{ shift.code }}</b>
                            <span>{{ cell.post }}</span>
                          </div>
                        }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
            <ul>
              @for (shift of catalog.shifts(); track shift.id) {
                <li>
                  <b>{{ shift.code }}</b> {{ shift.name }},
                  <span class="mono">{{ i18n.time(shift.start) }}–{{ i18n.time(shift.end) }}</span>
                </li>
              }
            </ul>
          </section>
        }
      } @else {
        <tn-load-state />
      }
    </div>
  `,
  styleUrl: './print-board.scss',
})
export class PrintBoard {
  /** Vêm da URL. */
  readonly unidade = input<string>();
  readonly setor = input<string>();
  readonly data = input<string>();

  private readonly api = inject(Api);
  private readonly clock = inject(Clock);
  private readonly session = inject(Session);
  protected readonly catalog = inject(CatalogStore);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly week = computed(() => {
    const asked = this.data() ?? '';
    return weekStartOf(/^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : this.clock.today());
  });
  protected readonly days = computed(() => eachDay(this.week(), addDays(this.week(), 6)));
  protected readonly schedule = rxResource({
    params: () => ({ from: this.week(), to: addDays(this.week(), 6) }),
    stream: ({ params }) => this.api.schedule(params),
  });

  protected readonly boards = computed(() => {
    if (!this.schedule.hasValue()) return [];
    const { assignments, weeks } = this.schedule.value();
    const cells = new Map(assignments.map((a) => [`${a.employeeId}|${a.date}`, a]));
    const sectorId = this.session.user()?.sectorId ?? this.setor();
    return this.catalog
      .sectors()
      .filter((s) =>
        sectorId ? s.id === sectorId : !this.unidade() || s.unitId === this.unidade(),
      )
      .map((sector) => ({
        sector,
        unit: this.catalog.unitById().get(sector.unitId)?.name ?? '',
        status: weeks.find((w) => w.sectorId === sector.id)?.status ?? ('draft' as const),
        rows: this.catalog
          .employees()
          .filter((e) => e.sectorId === sector.id)
          .map(({ id, name, role }) => ({
            id,
            name,
            role,
            cells: this.days().map((date) => {
              const assignment = cells.get(`${id}|${date}`);
              return {
                date,
                shift: this.catalog.shiftById().get(assignment?.shiftId ?? ''),
                post: this.catalog.postById().get(assignment?.postId ?? '')?.name,
              };
            }),
          })),
      }));
  });

  protected print(): void {
    window.print();
  }

  protected back(): void {
    history.back();
  }
}
