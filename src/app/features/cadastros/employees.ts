import { Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { Api } from '../../core/api/api';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Employee, Id } from '../../domain/models';
import { Dialogs } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';
import { EmployeeForm } from './employee-form';
import { Records } from './records';

@Component({
  selector: 'tn-employees',
  imports: [Icon, LoadState],
  template: `
    <div class="tools">
      <div class="search">
        <label for="busca">{{ t('employees.search') }}</label>
        <input
          id="busca"
          class="input"
          type="search"
          [placeholder]="t('employees.searchHint')"
          [value]="term()"
          (input)="term.set($any($event.target).value)"
        />
      </div>
      <div>
        <label for="setor">{{ t('employees.sector') }}</label>
        <select
          id="setor"
          class="input"
          [value]="sectorId()"
          (change)="sectorId.set($any($event.target).value)"
        >
          <option value="">{{ t('common.all') }}</option>
          @for (sector of catalog.sectors(); track sector.id) {
            <option [value]="sector.id">{{ sectorLabel(sector.id) }}</option>
          }
        </select>
      </div>
      <button type="button" class="btn btn--primary" (click)="edit(null)">
        <tn-icon name="plus" />{{ t('employees.new') }}
      </button>
    </div>

    @if (results.error()) {
      <tn-load-state [failed]="true" (retry)="results.reload()" />
    } @else if (results.hasValue()) {
      <div class="panel table-scroll" [attr.aria-busy]="results.isLoading()">
        <table class="table">
          <caption class="sr-only">
            {{
              t('catalog.employees')
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">{{ t('employees.name') }}</th>
              <th scope="col">{{ t('employees.sector') }}</th>
              <th scope="col">{{ t('employees.skills') }}</th>
              <th scope="col" class="num">{{ t('employees.weeklyHours') }}</th>
              <th scope="col">
                <span class="sr-only">{{ t('catalog.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            @for (person of results.value(); track person.id) {
              <tr>
                <th scope="row">
                  {{ person.name }}<br /><small>{{ person.role }}</small>
                </th>
                <td>{{ sectorLabel(person.sectorId) }}</td>
                <td>{{ skillNames(person) }}</td>
                <td class="num">{{ person.weeklyHours }}h</td>
                <td class="actions">
                  <button
                    type="button"
                    class="btn btn--quiet btn--icon"
                    [attr.aria-label]="t('catalog.editItem', { name: person.name })"
                    (click)="edit(person)"
                  >
                    <tn-icon name="pencil" />
                  </button>
                  <button
                    type="button"
                    class="btn btn--quiet btn--icon"
                    [attr.aria-label]="t('catalog.deleteItem', { name: person.name })"
                    (click)="records.remove('employees', person.id, person.name)"
                  >
                    <tn-icon name="trash-2" />
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="soft">{{ t('employees.empty') }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <tn-load-state />
    }
  `,
  styles: `
    .tools {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: 0.75rem;
      margin-bottom: 1rem;
    }
    .search {
      flex: 1 1 16rem;
      max-width: 26rem;
    }
    label {
      display: block;
      margin-bottom: 0.25rem;
      font-weight: 600;
      font-size: 0.9375rem;
    }
    .tools .btn {
      margin-left: auto;
    }
    small {
      font-weight: 400;
      font-size: 0.875rem;
      color: var(--ink-soft);
    }
  `,
})
export class Employees {
  protected readonly t = inject(I18n).t;
  protected readonly catalog = inject(CatalogStore);
  protected readonly records = inject(Records);
  private readonly dialogs = inject(Dialogs);
  private readonly api = inject(Api);

  protected readonly term = signal('');
  protected readonly sectorId = signal('');
  private readonly debounced = toSignal(
    toObservable(this.term).pipe(debounceTime(250), distinctUntilChanged()),
    { initialValue: '' },
  );

  /** Uma busca nova cancela a anterior. Gravar um cadastro também refaz a busca. */
  protected readonly results = rxResource({
    params: () => ({
      q: this.debounced(),
      sectorId: this.sectorId(),
      version: this.catalog.employees(),
    }),
    stream: ({ params }) => this.api.searchEmployees(params.q, params.sectorId),
  });

  private readonly sectorLabels = computed(
    () =>
      new Map(
        this.catalog
          .sectors()
          .map((s) => [s.id, `${s.name}, ${this.catalog.unitById().get(s.unitId)?.name ?? ''}`]),
      ),
  );

  protected sectorLabel(id: Id): string {
    return this.sectorLabels().get(id) ?? '';
  }

  protected skillNames(person: Employee): string {
    const names = person.skillIds.map((id) => this.catalog.skillById().get(id)?.name ?? '');
    return names.join(', ') || this.t('common.none');
  }

  protected edit(person: Employee | null): void {
    this.dialogs.open(EmployeeForm, person);
  }
}
