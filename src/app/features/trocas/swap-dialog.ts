import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Api } from '../../core/api/api';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Assignment } from '../../domain/models';
import { DialogFrame } from '../../shared/ui/dialog';
import { Field, FieldInput } from '../../shared/ui/field';
import { Toasts } from '../../shared/ui/toasts';

export interface SwapDialogData {
  assignment: Assignment;
  /** Turnos dos colegas que ainda podem ser trocados. */
  others: Assignment[];
}

@Component({
  selector: 'tn-swap-dialog',
  imports: [DialogFrame, Field, FieldInput, ReactiveFormsModule],
  template: `
    <tn-dialog [heading]="t('ask.title')">
      <form id="troca" class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
        <p class="form-wide">{{ t('ask.yours', { shift: describe(data.assignment) }) }}</p>
        <fieldset class="form-wide">
          <legend class="sr-only">{{ t('ask.type') }}</legend>
          <label class="check">
            <input type="radio" formControlName="type" value="swap" />{{ t('ask.swap') }}
          </label>
          <label class="check">
            <input type="radio" formControlName="type" value="offer" />{{ t('ask.offer') }}
          </label>
        </fieldset>
        @if (type() === 'swap') {
          <tn-field [label]="t('ask.colleague')" [control]="c.colleagueId">
            <select tnInput formControlName="colleagueId">
              <option value="">{{ t('ask.choose') }}</option>
              @for (person of colleagues(); track person.id) {
                <option [value]="person.id">{{ person.name }}</option>
              }
            </select>
          </tn-field>
          <tn-field [label]="t('ask.theirShift')" [control]="c.assignmentId">
            <select tnInput formControlName="assignmentId">
              <option value="">{{ t('ask.choose') }}</option>
              @for (option of theirShifts(); track option.id) {
                <option [value]="option.id">{{ describe(option) }}</option>
              }
            </select>
          </tn-field>
        }
        <p class="form-wide soft">{{ t('ask.note') }}</p>
      </form>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close()">{{ t('common.cancel') }}</button>
        <button type="submit" form="troca" class="btn btn--primary" [disabled]="sending()">
          {{ t('ask.send') }}
        </button>
      </ng-container>
    </tn-dialog>
  `,
})
export class SwapDialog {
  protected readonly data = inject<SwapDialogData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly api = inject(Api);
  private readonly catalog = inject(CatalogStore);
  private readonly toasts = inject(Toasts);
  private readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly sending = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    type: ['swap' as 'swap' | 'offer'],
    colleagueId: ['', Validators.required],
    assignmentId: ['', Validators.required],
  });
  protected readonly c = this.form.controls;
  protected readonly type = toSignal(this.c.type.valueChanges, {
    initialValue: this.c.type.value,
  });
  private readonly colleagueId = toSignal(this.c.colleagueId.valueChanges, { initialValue: '' });

  protected readonly colleagues = computed(() => {
    const ids = new Set(this.data.others.map((a) => a.employeeId));
    return this.catalog
      .employees()
      .filter((e) => ids.has(e.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly theirShifts = computed(() =>
    this.data.others
      .filter((a) => a.employeeId === this.colleagueId())
      .sort((a, b) => a.date.localeCompare(b.date)),
  );

  constructor() {
    this.c.colleagueId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.c.assignmentId.setValue(''));
    // Oferta não tem colega nem turno em troca: campos desligados não invalidam o formulário.
    this.c.type.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      for (const control of [this.c.colleagueId, this.c.assignmentId]) {
        if (type === 'offer') control.disable();
        else control.enable();
      }
    });
  }

  protected describe(assignment: Assignment): string {
    const shift = this.catalog.shiftById().get(assignment.shiftId);
    const day = `${this.i18n.date(assignment.date, 'weekdayShort')} ${this.i18n.date(assignment.date, 'dayMonth')}`;
    return shift ? `${day}, ${shift.name}, ${this.i18n.time(shift.start)}` : day;
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const { type, assignmentId } = this.form.getRawValue();
    this.sending.set(true);
    this.api
      .requestSwap({
        type,
        assignmentId: this.data.assignment.id,
        colleagueAssignmentId: type === 'swap' ? assignmentId : null,
      })
      .subscribe({
        next: () => {
          this.toasts.show(this.t(type === 'swap' ? 'ask.sentSwap' : 'ask.sentOffer'));
          this.ref.close(true);
        },
        error: () => this.sending.set(false),
      });
  }
}
