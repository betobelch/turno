import { Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Api } from '../../core/api/api';
import { I18n } from '../../core/i18n/i18n';
import type { AuditEntry } from '../../domain/models';
import { LoadState } from '../../shared/ui/load-state';

const PAGE = 50;

/** Quem fez o quê e quando. O registro só cresce: não há como editar pela tela. */
@Component({
  selector: 'tn-history',
  imports: [LoadState],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>{{ t('title.history') }}</h1>
          <p>{{ t('history.intro') }}</p>
        </div>
        <div>
          <label for="tipo">{{ t('history.filter') }}</label>
          <select id="tipo" class="input" (change)="filter($any($event.target).value)">
            <option value="">{{ t('history.all') }}</option>
            <option value="shift">{{ t('history.shifts') }}</option>
            <option value="week">{{ t('history.weeks') }}</option>
            <option value="swap">{{ t('title.swaps') }}</option>
            <option value="catalog">{{ t('title.catalog') }}</option>
            <option value="rules">{{ t('title.rules') }}</option>
          </select>
        </div>
      </div>
      @if (page.error()) {
        <tn-load-state [failed]="true" (retry)="page.reload()" />
      } @else if (page.hasValue()) {
        <div class="panel table-scroll" [attr.aria-busy]="page.isLoading()">
          <table class="table">
            <caption class="sr-only">
              {{
                t('title.history')
              }}
            </caption>
            <thead>
              <tr>
                <th scope="col">{{ t('history.when') }}</th>
                <th scope="col">{{ t('history.who') }}</th>
                <th scope="col">{{ t('history.what') }}</th>
              </tr>
            </thead>
            <tbody>
              @for (entry of page.value().items; track entry.id) {
                <tr>
                  <td class="mono when">{{ i18n.instant(entry.at) }}</td>
                  <td class="who">{{ entry.actorName }}</td>
                  <td>
                    {{ describe(entry) }}
                    @if (entry.detail) {
                      <span class="soft">{{ entry.detail }}</span>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="3" class="soft">{{ t('history.empty') }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (page.value().items.length < page.value().total) {
          <button type="button" class="btn more" (click)="limit.set(limit() + size)">
            {{ t('history.more') }}
          </button>
        }
      } @else {
        <tn-load-state />
      }
    </div>
  `,
  styles: `
    label {
      display: block;
      margin-bottom: 0.25rem;
      font-weight: 600;
      font-size: 0.9375rem;
    }
    .when {
      width: 11rem;
      font-size: 0.875rem;
      white-space: nowrap;
    }
    .who {
      width: 13rem;
    }
    .more {
      margin-top: 1rem;
    }
  `,
})
export class History {
  private readonly api = inject(Api);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly size = PAGE;
  protected readonly group = signal('');
  protected readonly limit = signal(PAGE);

  protected readonly page = rxResource({
    params: () => ({ group: this.group(), limit: this.limit() }),
    stream: ({ params }) => this.api.audit(params.group, 0, params.limit),
  });

  protected filter(group: string): void {
    this.group.set(group);
    this.limit.set(PAGE);
  }

  protected describe({ action, subject, date }: AuditEntry): string {
    const day = date
      ? `${this.i18n.date(date, 'weekdayShort')} ${this.i18n.date(date, 'dayMonth')}`
      : '';
    return this.t(`audit.${action}`, { subject, day });
  }
}
