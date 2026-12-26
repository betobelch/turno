import { DOCUMENT, Component, computed, inject, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { debounceTime, filter, forkJoin, map } from 'rxjs';
import { Api } from '../../core/api/api';
import { Session } from '../../core/auth/session';
import { CatalogStore } from '../../core/catalog.store';
import { Clock } from '../../core/clock';
import { I18n } from '../../core/i18n/i18n';
import { type EmployeeReport, reportByEmployee, toCsv } from '../../domain/reports';
import { addDays, weekStartOf } from '../../domain/time';
import { endsAfterStart } from '../../shared/forms/validators';
import { Field, FieldInput } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';
import { HoursChart } from './hours-chart';

type SortKey = 'name' | 'shifts' | 'workedMinutes' | 'nightMinutes' | 'daysOff' | 'swaps';

@Component({
  selector: 'tn-reports',
  imports: [Field, FieldInput, HoursChart, Icon, LoadState, ReactiveFormsModule, RouterLink],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class Reports {
  private readonly api = inject(Api);
  private readonly catalog = inject(CatalogStore);
  private readonly document = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  private readonly week = weekStartOf(inject(Clock).today());
  protected readonly ownSector = inject(Session).user()?.sectorId ?? null;
  protected readonly sectorOptions = computed(() =>
    this.catalog.sectors().map((s) => ({
      id: s.id,
      label: `${s.name}, ${this.catalog.unitById().get(s.unitId)?.name ?? ''}`,
    })),
  );

  protected readonly form = inject(NonNullableFormBuilder).group({
    from: [addDays(this.week, -7), Validators.required],
    to: [addDays(this.week, 6), [Validators.required, endsAfterStart]],
    sectorId: [this.ownSector ?? this.catalog.sectors()[0]?.id ?? ''],
  });
  protected readonly c = this.form.controls;

  /** Só um período válido chega ao relatório; enquanto a data é digitada, vale o anterior. */
  protected readonly criteria = toSignal(
    this.form.valueChanges.pipe(
      debounceTime(200),
      filter(() => this.form.valid),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );

  protected readonly data = rxResource({
    params: () => ({ from: this.criteria().from, to: this.criteria().to }),
    stream: ({ params }) =>
      forkJoin({ schedule: this.api.schedule(params), swaps: this.api.swaps() }),
  });

  protected readonly columns = [
    { key: 'name', label: 'employees.name' },
    { key: 'shifts', label: 'catalog.shifts' },
    { key: 'workedMinutes', label: 'reports.hours' },
    { key: 'nightMinutes', label: 'reports.nightHours' },
    { key: 'daysOff', label: 'reports.daysOff' },
    { key: 'swaps', label: 'title.swaps' },
  ] as const;
  protected readonly sort = signal<{ key: SortKey; descending: boolean }>({
    key: 'name',
    descending: false,
  });

  protected readonly rows = computed(() => {
    if (!this.data.hasValue()) return [];
    const { schedule, swaps } = this.data.value();
    const { from, to, sectorId } = this.criteria();
    const unit = this.catalog.unitById().get(this.catalog.sectorById().get(sectorId)?.unitId ?? '');
    const { key, descending } = this.sort();
    const value = (r: EmployeeReport) => (key === 'name' ? r.employee.name : r[key]);
    return reportByEmployee({
      from,
      to,
      employees: this.catalog.employees().filter((e) => e.sectorId === sectorId),
      assignments: schedule.assignments,
      shifts: this.catalog.shiftById(),
      swaps,
      nightOf: () => unit ?? { nightStart: '22:00', nightEnd: '05:00' },
    }).sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      const order = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
      return descending ? -order : order;
    });
  });

  constructor() {
    this.c.from.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.c.to.updateValueAndValidity());
  }

  protected sortBy(key: SortKey): void {
    this.sort.update((s) => ({
      key,
      // Números começam pelo maior; nomes, pela letra A.
      descending: s.key === key ? !s.descending : key !== 'name',
    }));
  }

  protected exportCsv(): void {
    const { from, to } = this.criteria();
    const csv = toCsv([
      this.columns.map((c) => this.t(c.label)),
      ...this.rows().map((r) => [
        r.employee.name,
        r.shifts,
        r.workedMinutes / 60,
        r.nightMinutes / 60,
        r.daysOff,
        r.swaps,
      ]),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = `turno-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
