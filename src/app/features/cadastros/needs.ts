import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { CoverageNeed } from '../../domain/models';
import { atLeastOne } from '../../shared/forms/validators';
import { Checklist } from '../../shared/ui/checklist';
import { DialogFrame, Dialogs } from '../../shared/ui/dialog';
import { Field, FieldInput } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';
import { Magnet } from '../../shared/ui/magnet';
import { Records } from './records';

const WEEK = [1, 2, 3, 4, 5, 6, 0];

@Component({
  selector: 'tn-need-form',
  imports: [Checklist, DialogFrame, Field, FieldInput, ReactiveFormsModule],
  template: `
    <tn-dialog [heading]="t(need ? 'needs.edit' : 'needs.new')">
      <form id="necessidade" class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
        <tn-field class="form-wide" [label]="t('needs.post')" [control]="c.postId">
          <select tnInput formControlName="postId">
            @for (post of catalog.posts(); track post.id) {
              <option [value]="post.id">{{ postLabel(post.id) }}</option>
            }
          </select>
        </tn-field>
        <tn-field [label]="t('needs.shift')" [control]="c.shiftId">
          <select tnInput formControlName="shiftId">
            @for (shift of catalog.shifts(); track shift.id) {
              <option [value]="shift.id">{{ shift.name }}</option>
            }
          </select>
        </tn-field>
        <tn-field [label]="t('needs.quantity')" [control]="c.quantity">
          <input tnInput type="number" min="1" max="99" formControlName="quantity" />
        </tn-field>
        <tn-checklist
          class="form-wide"
          [legend]="t('needs.weekdays')"
          [options]="weekdays"
          formControlName="weekdays"
        />
        <tn-checklist
          class="form-wide"
          [legend]="t('needs.skills')"
          [options]="skills"
          formControlName="skillIds"
        />
      </form>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close()">{{ t('common.cancel') }}</button>
        <button type="submit" form="necessidade" class="btn btn--primary">
          {{ t('common.save') }}
        </button>
      </ng-container>
    </tn-dialog>
  `,
})
export class NeedForm {
  protected readonly need = inject<CoverageNeed | null>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly catalog = inject(CatalogStore);
  private readonly i18n = inject(I18n);
  private readonly records = inject(Records);
  protected readonly t = this.i18n.t;

  protected readonly form = inject(NonNullableFormBuilder).group({
    postId: [this.need?.postId ?? this.catalog.posts()[0]?.id ?? '', Validators.required],
    shiftId: [this.need?.shiftId ?? this.catalog.shifts()[0]?.id ?? '', Validators.required],
    quantity: [
      this.need?.quantity ?? 1,
      [Validators.required, Validators.min(1), Validators.max(99)],
    ],
    weekdays: [this.need?.weekdays ?? [1, 2, 3, 4, 5], atLeastOne],
    skillIds: [this.need?.skillIds ?? []],
  });
  protected readonly c = this.form.controls;
  protected readonly weekdays = WEEK.map((d) => ({ value: d, label: this.i18n.weekday(d) }));
  protected readonly skills = this.catalog.skills().map((s) => ({ value: s.id, label: s.name }));

  protected postLabel(id: string): string {
    return postPath(this.catalog, id);
  }

  protected submit(): void {
    this.records.submit(this.form, this.ref, 'needs', () => this.form.getRawValue(), this.need?.id);
  }
}

function postPath(catalog: CatalogStore, postId: string): string {
  const post = catalog.postById().get(postId);
  const sector = catalog.sectorById().get(post?.sectorId ?? '');
  const unit = catalog.unitById().get(sector?.unitId ?? '');
  return [post?.name, sector?.name, unit?.name].filter(Boolean).join(', ');
}

@Component({
  selector: 'tn-needs',
  imports: [Icon, Magnet],
  template: `
    <div class="page-head">
      <p>{{ t('needs.intro') }}</p>
      <button type="button" class="btn btn--primary" (click)="edit(null)">
        <tn-icon name="plus" />{{ t('needs.new') }}
      </button>
    </div>
    @for (group of groups(); track group.postId) {
      <section class="panel">
        <h2>{{ group.label }}</h2>
        <ul>
          @for (row of group.rows; track row.need.id) {
            <li>
              @if (row.shift; as shift) {
                <tn-magnet [shift]="shift" />
              }
              <p>
                <strong>{{ i18n.plural('needs.people', row.need.quantity) }}</strong>
                @if (row.skills) {
                  {{ t('needs.with', { skills: row.skills }) }}
                }
                <br /><span class="soft">{{ row.days }}</span>
              </p>
              <span>
                <button
                  type="button"
                  class="btn btn--quiet btn--icon"
                  [attr.aria-label]="t('catalog.editItem', { name: row.label })"
                  (click)="edit(row.need)"
                >
                  <tn-icon name="pencil" />
                </button>
                <button
                  type="button"
                  class="btn btn--quiet btn--icon"
                  [attr.aria-label]="t('catalog.deleteItem', { name: row.label })"
                  (click)="records.remove('needs', row.need.id, row.label)"
                >
                  <tn-icon name="trash-2" />
                </button>
              </span>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    section {
      margin-bottom: 1rem;
    }
    h2 {
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--line);
      font-size: 1.0625rem;
    }
    li {
      display: grid;
      grid-template-columns: 9.5rem 1fr auto;
      align-items: center;
      gap: 0.5rem 1.25rem;
      padding: 0.625rem 1rem;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border: 0;
    }
    @media (max-width: 34rem) {
      li {
        grid-template-columns: 1fr auto;
      }
      p {
        grid-column: 1 / -1;
        grid-row: 2;
      }
    }
  `,
})
export class Needs {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly records = inject(Records);
  private readonly catalog = inject(CatalogStore);
  private readonly dialogs = inject(Dialogs);

  protected readonly groups = computed(() =>
    this.catalog
      .posts()
      .map((post) => ({
        postId: post.id,
        label: postPath(this.catalog, post.id),
        rows: this.catalog
          .needs()
          .filter((need) => need.postId === post.id)
          .map((need) => {
            const shift = this.catalog.shiftById().get(need.shiftId);
            return {
              need,
              shift,
              label: `${post.name}, ${shift?.name ?? ''}`,
              skills: need.skillIds.map((id) => this.catalog.skillById().get(id)?.name).join(', '),
              days: WEEK.filter((d) => need.weekdays.includes(d))
                .map((d) => this.i18n.weekday(d))
                .join(', '),
            };
          }),
      }))
      .filter((group) => group.rows.length > 0),
  );

  protected edit(need: CoverageNeed | null): void {
    this.dialogs.open(NeedForm, need);
  }
}
