import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { merge } from 'rxjs';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import { SHIFT_COLORS, type ShiftTemplate } from '../../domain/models';
import {
  breakFitsShift,
  endDiffersFromStart,
  requiredText,
  unique,
} from '../../shared/forms/validators';
import { DialogFrame } from '../../shared/ui/dialog';
import { Field, FieldInput } from '../../shared/ui/field';
import { Magnet } from '../../shared/ui/magnet';
import { Records } from './records';

@Component({
  selector: 'tn-shift-form',
  imports: [DialogFrame, Field, FieldInput, Magnet, ReactiveFormsModule],
  template: `
    <tn-dialog [heading]="shift ? t('catalog.editItem', { name: shift.name }) : t('shifts.new')">
      <form id="turno" class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
        <tn-field [label]="t('shifts.name')" [control]="c.name">
          <input tnInput type="text" autocomplete="off" formControlName="name" />
        </tn-field>
        <tn-field [label]="t('shifts.code')" [hint]="t('shifts.codeHint')" [control]="c.code">
          <input tnInput type="text" autocomplete="off" maxlength="3" formControlName="code" />
        </tn-field>
        <tn-field [label]="t('shifts.start')" [control]="c.start">
          <input tnInput type="time" formControlName="start" />
        </tn-field>
        <tn-field [label]="t('shifts.end')" [hint]="t('shifts.endHint')" [control]="c.end">
          <input tnInput type="time" formControlName="end" />
        </tn-field>
        <tn-field [label]="t('shifts.breakMinutes')" [control]="c.breakMinutes">
          <input tnInput type="number" min="0" step="5" formControlName="breakMinutes" />
        </tn-field>
        <fieldset class="form-wide">
          <legend>{{ t('shifts.color') }}</legend>
          <div class="colors">
            @for (color of colors; track color) {
              <label
                [style.--fill]="'var(--' + color + ')'"
                [style.--edge]="'var(--' + color + '-edge)'"
              >
                <input type="radio" class="sr-only" formControlName="color" [value]="color" />
                <span>{{ i18n.of('color', color) }}</span>
              </label>
            }
          </div>
        </fieldset>
        <div class="form-wide preview">
          <span class="soft">{{ t('shifts.preview') }}</span>
          <tn-magnet [shift]="preview()" />
        </div>
      </form>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close()">{{ t('common.cancel') }}</button>
        <button type="submit" form="turno" class="btn btn--primary">{{ t('common.save') }}</button>
      </ng-container>
    </tn-dialog>
  `,
  styles: `
    legend {
      padding: 0;
      margin-bottom: 0.375rem;
      font-weight: 600;
      font-size: 0.9375rem;
    }
    .colors {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .colors span {
      display: block;
      padding: 0.25rem 0.75rem 0.25rem 1rem;
      border-radius: var(--radius);
      background: linear-gradient(var(--edge), var(--edge)) left / 5px 100% no-repeat var(--fill);
      color: var(--magnet-ink);
      cursor: pointer;
    }
    .colors input:checked + span {
      outline: 2px solid var(--ink);
      outline-offset: 2px;
    }
    .colors input:focus-visible + span {
      outline: 3px solid var(--pen);
      outline-offset: 2px;
    }
    .preview {
      display: flex;
      align-items: center;
      gap: 1rem;
    }
  `,
})
export class ShiftForm {
  protected readonly shift = inject<ShiftTemplate | null>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly catalog = inject(CatalogStore);
  private readonly records = inject(Records);
  protected readonly colors = SHIFT_COLORS;

  private readonly others = this.catalog.shifts().filter((s) => s.id !== this.shift?.id);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [
      this.shift?.name ?? '',
      [requiredText, Validators.maxLength(30), unique(this.others.map((s) => s.name))],
    ],
    code: [
      this.shift?.code ?? '',
      [requiredText, Validators.maxLength(3), unique(this.others.map((s) => s.code))],
    ],
    start: [this.shift?.start ?? '08:00', Validators.required],
    end: [this.shift?.end ?? '17:00', [Validators.required, endDiffersFromStart]],
    breakMinutes: [
      this.shift?.breakMinutes ?? 60,
      [Validators.required, Validators.min(0), breakFitsShift],
    ],
    color: [this.shift?.color ?? SHIFT_COLORS[0]],
  });
  protected readonly c = this.form.controls;

  private readonly value = toSignal(this.form.valueChanges);
  protected readonly preview = computed<ShiftTemplate>(() => {
    this.value();
    const value = this.form.getRawValue();
    return { id: '', ...value, code: value.code || '?' };
  });

  constructor() {
    // Fim e intervalo dependem dos outros horários.
    merge(this.c.start.valueChanges, this.c.end.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.c.end.updateValueAndValidity({ emitEvent: false });
        this.c.breakMinutes.updateValueAndValidity({ emitEvent: false });
      });
  }

  protected submit(): void {
    this.records.submit(
      this.form,
      this.ref,
      'shifts',
      () => {
        const value = this.form.getRawValue();
        return { ...value, name: value.name.trim(), code: value.code.trim().toUpperCase() };
      },
      this.shift?.id,
    );
  }
}
