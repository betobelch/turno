import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import type { EmployeeReport } from '../../domain/reports';

/** Horas por pessoa, separadas em diurnas e noturnas. A tabela da página tem os mesmos dados. */
@Component({
  selector: 'tn-hours-chart',
  template: `
    <figure>
      <figcaption>
        <h2>{{ i18n.t('reports.chart') }}</h2>
        <span class="key"><i class="day"></i>{{ i18n.t('reports.dayHours') }}</span>
        <span class="key"><i class="night"></i>{{ i18n.t('reports.nightHours') }}</span>
      </figcaption>
      <ul>
        @for (bar of bars(); track bar.id) {
          <li>
            <span class="name">{{ bar.name }}</span>
            <span class="track">
              @if (bar.day) {
                <span class="day" [style.width.%]="bar.day"></span>
              }
              @if (bar.night) {
                <span class="night" [style.width.%]="bar.night"></span>
              }
              <span class="mono total">{{ bar.total }}</span>
            </span>
            <span class="tip" aria-hidden="true">{{ bar.detail }}</span>
            <span class="sr-only">{{ bar.detail }}</span>
          </li>
        }
      </ul>
    </figure>
  `,
  styles: `
    figure {
      margin: 0;
      padding: 1rem;
    }
    figcaption {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 1.25rem;
      margin-bottom: 0.875rem;
    }
    .key {
      display: inline-flex;
      align-items: center;
      gap: 0.4375rem;
      font-size: 0.875rem;
    }
    i {
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 2px;
    }
    li {
      position: relative;
      display: grid;
      grid-template-columns: 10rem 1fr;
      align-items: center;
      gap: 0.75rem;
      min-height: 1.625rem;
    }
    li:hover {
      background: var(--sunken);
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 0.9375rem;
    }
    .track {
      display: flex;
      align-items: center;
      gap: 2px;
      padding-right: 4rem;
    }
    .track > span:not(.total) {
      height: 0.875rem;
    }
    .track > :nth-last-child(2) {
      border-radius: 0 4px 4px 0;
    }
    .day {
      background: var(--chart-day);
    }
    .night {
      background: var(--chart-night);
    }
    .total {
      margin-left: 0.375rem;
      margin-right: -4rem;
      font-size: 0.8125rem;
    }
    .tip {
      display: none;
      position: absolute;
      z-index: 1;
      left: 10.75rem;
      bottom: 100%;
      padding: 0.25rem 0.625rem;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius);
      background: var(--surface);
      font-size: 0.875rem;
      pointer-events: none;
    }
    li:hover .tip {
      display: block;
    }
    @media (max-width: 34rem) {
      li {
        grid-template-columns: 7rem 1fr;
      }
    }
  `,
})
export class HoursChart {
  readonly rows = input.required<readonly EmployeeReport[]>();
  protected readonly i18n = inject(I18n);

  protected readonly bars = computed(() => {
    const { hours, t } = this.i18n;
    const rows = this.rows();
    const max = Math.max(1, ...rows.map((r) => r.workedMinutes));
    return rows.map(({ employee, workedMinutes, nightMinutes }) => {
      // A faixa noturna é tempo de relógio e pode passar das horas líquidas em um turno curto.
      const night = Math.min(nightMinutes, workedMinutes);
      const day = workedMinutes - night;
      return {
        id: employee.id,
        name: employee.name,
        day: (day / max) * 100,
        night: (night / max) * 100,
        total: hours(workedMinutes),
        detail: `${employee.name}: ${t('reports.dayHours')} ${hours(day)}, ${t('reports.nightHours')} ${hours(night)}`,
      };
    });
  });
}
