import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Employee, Unavailability } from '../../domain/models';
import {
  endsAfterStart,
  noPeriodOverlap,
  requiredText,
  unique,
} from '../../shared/forms/validators';
import { Checklist } from '../../shared/ui/checklist';
import { DialogFrame } from '../../shared/ui/dialog';
import { Field, FieldInput } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';
import { Records } from './records';

@Component({
  selector: 'tn-employee-form',
  imports: [Checklist, DialogFrame, Field, FieldInput, Icon, ReactiveFormsModule],
  template: `
    <tn-dialog
      [heading]="person ? t('catalog.editItem', { name: person.name }) : t('employees.new')"
      style="--dialog-width: 42rem"
    >
      <form id="funcionario" class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
        <tn-field class="form-wide" [label]="t('employees.name')" [control]="c.name">
          <input tnInput type="text" autocomplete="off" formControlName="name" />
        </tn-field>
        <tn-field [label]="t('employees.role')" [control]="c.role">
          <input tnInput type="text" list="cargos" autocomplete="off" formControlName="role" />
        </tn-field>
        <datalist id="cargos">
          @for (role of roles(); track role) {
            <option [value]="role"></option>
          }
        </datalist>
        <tn-field [label]="t('employees.weeklyHours')" [control]="c.weeklyHours">
          <input tnInput type="number" min="1" max="60" formControlName="weeklyHours" />
        </tn-field>
        <tn-field [label]="t('employees.sector')" [control]="c.sectorId">
          <select tnInput formControlName="sectorId">
            @for (sector of catalog.sectors(); track sector.id) {
              <option [value]="sector.id">
                {{ sector.name }}, {{ catalog.unitById().get(sector.unitId)?.name }}
              </option>
            }
          </select>
        </tn-field>
        <tn-field
          [label]="t('employees.defaultPost')"
          [hint]="t('employees.defaultPostHint')"
          [control]="c.defaultPostId"
        >
          <select tnInput formControlName="defaultPostId">
            @for (post of posts(); track post.id) {
              <option [value]="post.id">{{ post.name }}</option>
            }
          </select>
        </tn-field>
        <tn-checklist
          class="form-wide"
          [legend]="t('employees.skills')"
          [options]="skillOptions()"
          formControlName="skillIds"
        />
        <tn-checklist
          class="form-wide"
          [legend]="t('employees.fixedDaysOff')"
          [options]="weekdays()"
          formControlName="fixedDaysOff"
        />

        <fieldset class="form-wide periods" formArrayName="unavailabilities">
          <legend>{{ t('employees.unavailabilities') }}</legend>
          <p class="soft">{{ t('employees.unavailabilitiesHint') }}</p>
          @for (period of c.unavailabilities.controls; track period; let i = $index) {
            <div class="period" [formGroupName]="i">
              <tn-field [label]="t('common.from')" [control]="period.controls.from">
                <input tnInput type="date" formControlName="from" />
              </tn-field>
              <tn-field [label]="t('common.to')" [control]="period.controls.to">
                <input tnInput type="date" formControlName="to" />
              </tn-field>
              <button
                type="button"
                class="btn btn--quiet btn--icon"
                [attr.aria-label]="t('employees.removePeriod', { n: i + 1 })"
                (click)="c.unavailabilities.removeAt(i)"
              >
                <tn-icon name="trash-2" />
              </button>
            </div>
          }
          <button type="button" class="btn btn--small" (click)="addPeriod()">
            <tn-icon name="calendar-off" [size]="16" />{{ t('employees.addPeriod') }}
          </button>
        </fieldset>
      </form>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close()">{{ t('common.cancel') }}</button>
        <button type="submit" form="funcionario" class="btn btn--primary">
          {{ t('common.save') }}
        </button>
      </ng-container>
    </tn-dialog>
  `,
  styles: `
    .periods {
      display: grid;
      justify-items: start;
      gap: 0.625rem;
      padding-top: 1rem;
      border-top: 1px solid var(--line);
      font-size: 0.9375rem;
    }
    legend {
      float: left;
      padding: 0;
      font-weight: 600;
    }
    .period {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      align-items: end;
      gap: 0.75rem;
      width: 100%;
    }
  `,
})
export class EmployeeForm {
  protected readonly person = inject<Employee | null>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly catalog = inject(CatalogStore);
  private readonly i18n = inject(I18n);
  private readonly records = inject(Records);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly t = this.i18n.t;

  protected readonly form = this.fb.group({
    name: [
      this.person?.name ?? '',
      [
        requiredText,
        Validators.maxLength(80),
        unique(
          this.catalog
            .employees()
            .filter((e) => e.id !== this.person?.id)
            .map((e) => e.name),
        ),
      ],
    ],
    role: [this.person?.role ?? '', [requiredText, Validators.maxLength(60)]],
    weeklyHours: [
      this.person?.weeklyHours ?? 44,
      [Validators.required, Validators.min(1), Validators.max(60)],
    ],
    sectorId: [this.person?.sectorId ?? this.catalog.sectors()[0]?.id ?? '', Validators.required],
    defaultPostId: [this.person?.defaultPostId ?? '', Validators.required],
    skillIds: [this.person?.skillIds ?? []],
    fixedDaysOff: [this.person?.fixedDaysOff ?? []],
    unavailabilities: this.fb.array(
      (this.person?.unavailabilities ?? []).map((period) => this.periodGroup(period)),
    ),
  });
  protected readonly c = this.form.controls;

  private readonly sectorId = toSignal(this.c.sectorId.valueChanges, {
    initialValue: this.c.sectorId.value,
  });
  protected readonly posts = computed(() =>
    this.catalog.posts().filter((p) => p.sectorId === this.sectorId()),
  );
  protected readonly roles = computed(() => [
    ...new Set(this.catalog.employees().map((e) => e.role)),
  ]);
  protected readonly skillOptions = computed(() =>
    this.catalog.skills().map((s) => ({ value: s.id, label: s.name })),
  );
  protected readonly weekdays = computed(() =>
    [1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, label: this.i18n.weekday(d) })),
  );

  constructor() {
    // Mudar de setor troca os postos possíveis.
    this.c.sectorId.valueChanges.pipe(takeUntilDestroyed()).subscribe((sectorId) => {
      const first = this.catalog.posts().find((p) => p.sectorId === sectorId);
      this.c.defaultPostId.setValue(first?.id ?? '');
    });
    if (!this.person) this.c.sectorId.setValue(this.c.sectorId.value);
    // Um período depende dos outros: qualquer mudança valida todos de novo. A validação sobe até
    // o formulário e avisa a tela, por isso a guarda contra a volta.
    let checking = false;
    this.c.unavailabilities.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (checking) return;
      checking = true;
      for (const period of this.c.unavailabilities.controls) {
        period.controls.from.updateValueAndValidity();
        period.controls.to.updateValueAndValidity();
      }
      checking = false;
    });
  }

  private periodGroup(period: Unavailability) {
    return this.fb.group({
      id: [period.id],
      from: [period.from, [Validators.required, noPeriodOverlap]],
      to: [period.to, [Validators.required, endsAfterStart]],
    });
  }

  protected addPeriod(): void {
    this.c.unavailabilities.push(this.periodGroup({ id: crypto.randomUUID(), from: '', to: '' }));
  }

  protected submit(): void {
    this.records.submit(
      this.form,
      this.ref,
      'employees',
      () => {
        const value = this.form.getRawValue();
        return { ...value, name: value.name.trim(), role: value.role.trim() };
      },
      this.person?.id,
    );
  }
}
