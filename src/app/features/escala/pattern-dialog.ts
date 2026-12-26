import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Id, IsoDate } from '../../domain/models';
import type { PatternId } from '../../domain/patterns';
import { dateBetween, endsAfterStart } from '../../shared/forms/validators';
import { DialogFrame } from '../../shared/ui/dialog';
import { Field, FieldInput } from '../../shared/ui/field';

export interface PatternDialogData {
  people: number;
  from: IsoDate;
  to: IsoDate;
  min: IsoDate;
  max: IsoDate;
}

export interface PatternChoice {
  pattern: PatternId;
  shiftId: Id;
  from: IsoDate;
  to: IsoDate;
  stagger: boolean;
}

@Component({
  selector: 'tn-pattern-dialog',
  imports: [DialogFrame, Field, FieldInput, ReactiveFormsModule],
  template: `
    <tn-dialog [heading]="t('pattern.title')">
      <form id="padrao" class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
        <p class="form-wide">{{ i18n.plural('pattern.target', data.people) }}</p>
        <tn-field [label]="t('pattern.pattern')" [control]="c.pattern">
          <select tnInput formControlName="pattern">
            <option value="5x2">5x2</option>
            <option value="6x1">6x1</option>
            <option value="12x36">12x36</option>
          </select>
        </tn-field>
        <tn-field [label]="t('needs.shift')" [control]="c.shiftId">
          <select tnInput formControlName="shiftId">
            @for (shift of catalog.shifts(); track shift.id) {
              <option [value]="shift.id">
                {{ shift.name }}, {{ i18n.time(shift.start) }} – {{ i18n.time(shift.end) }}
              </option>
            }
          </select>
        </tn-field>
        <tn-field [label]="t('common.from')" [control]="c.from">
          <input tnInput type="date" [min]="data.min" [max]="data.max" formControlName="from" />
        </tn-field>
        <tn-field [label]="t('common.to')" [control]="c.to">
          <input tnInput type="date" [min]="data.min" [max]="data.max" formControlName="to" />
        </tn-field>
        <label class="check form-wide">
          <input type="checkbox" formControlName="stagger" />{{ t('pattern.stagger') }}
        </label>
        <p class="form-wide soft">{{ t('pattern.note') }}</p>
      </form>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close()">{{ t('common.cancel') }}</button>
        <button type="submit" form="padrao" class="btn btn--primary">
          {{ t('pattern.apply') }}
        </button>
      </ng-container>
    </tn-dialog>
  `,
})
export class PatternDialog {
  protected readonly data = inject<PatternDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PatternChoice>>(DialogRef);
  protected readonly catalog = inject(CatalogStore);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  private readonly inWindow = dateBetween(this.data.min, this.data.max);
  protected readonly form = inject(NonNullableFormBuilder).group({
    pattern: ['5x2' as PatternId],
    shiftId: [this.catalog.shifts()[0]?.id ?? '', Validators.required],
    from: [this.data.from, [Validators.required, this.inWindow]],
    to: [this.data.to, [Validators.required, endsAfterStart, this.inWindow]],
    stagger: [true],
  });
  protected readonly c = this.form.controls;

  constructor() {
    this.c.from.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.c.to.updateValueAndValidity());
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.valid) this.ref.close(this.form.getRawValue());
  }
}
