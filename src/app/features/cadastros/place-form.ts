import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Id, Post, Sector, Skill, Unit, UnitKind } from '../../domain/models';
import { requiredText, unique } from '../../shared/forms/validators';
import { Checklist } from '../../shared/ui/checklist';
import { DialogFrame } from '../../shared/ui/dialog';
import { Field, FieldInput } from '../../shared/ui/field';
import { Records } from './records';

export type PlaceFormData =
  | { kind: 'units'; item?: Unit }
  | { kind: 'sectors'; item?: Sector; parentId?: Id }
  | { kind: 'posts'; item?: Post; parentId?: Id }
  | { kind: 'skills'; item?: Skill };

const NEW_LABEL = {
  units: 'structure.newUnit',
  sectors: 'structure.newSector',
  posts: 'structure.newPost',
  skills: 'structure.newSkill',
} as const;

/** Um formulário para os quatro cadastros simples, que têm o nome em comum. */
@Component({
  selector: 'tn-place-form',
  imports: [Checklist, DialogFrame, Field, FieldInput, ReactiveFormsModule],
  template: `
    <tn-dialog
      [heading]="data.item ? t('catalog.editItem', { name: data.item.name }) : t(newLabel)"
      style="--dialog-width: 30rem"
    >
      <form id="local" class="form-grid" [formGroup]="form" (ngSubmit)="submit()">
        <tn-field class="form-wide" [label]="t('structure.name')" [control]="c.name">
          <input tnInput type="text" autocomplete="off" formControlName="name" />
        </tn-field>
        @if (data.kind === 'units') {
          <tn-field [label]="t('structure.kind')" [control]="c.kind">
            <select tnInput formControlName="kind">
              @for (kind of kinds; track kind) {
                <option [value]="kind">{{ i18n.of('kind', kind) }}</option>
              }
            </select>
          </tn-field>
          <tn-field [label]="t('structure.city')" [control]="c.city">
            <input tnInput type="text" autocomplete="off" formControlName="city" />
          </tn-field>
          <tn-field [label]="t('structure.nightStart')" [control]="c.nightStart">
            <input tnInput type="time" formControlName="nightStart" />
          </tn-field>
          <tn-field
            [label]="t('structure.nightEnd')"
            [hint]="t('structure.nightHint')"
            [control]="c.nightEnd"
          >
            <input tnInput type="time" formControlName="nightEnd" />
          </tn-field>
        }
        @if (data.kind === 'posts') {
          <tn-checklist
            class="form-wide"
            [legend]="t('structure.requiredSkills')"
            [options]="skills"
            formControlName="requiredSkillIds"
          />
        }
      </form>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close()">{{ t('common.cancel') }}</button>
        <button type="submit" form="local" class="btn btn--primary">{{ t('common.save') }}</button>
      </ng-container>
    </tn-dialog>
  `,
})
export class PlaceForm {
  protected readonly data = inject<PlaceFormData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly catalog = inject(CatalogStore);
  private readonly records = inject(Records);

  protected readonly newLabel = NEW_LABEL[this.data.kind];
  protected readonly kinds: UnitKind[] = ['garage', 'hospital', 'store', 'other'];
  protected readonly skills = this.catalog.skills().map((s) => ({ value: s.id, label: s.name }));

  private readonly unit = this.data.kind === 'units' ? this.data.item : undefined;
  private readonly post = this.data.kind === 'posts' ? this.data.item : undefined;

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [
      this.data.item?.name ?? '',
      [requiredText, Validators.maxLength(60), unique(this.siblingNames())],
    ],
    kind: [this.unit?.kind ?? ('garage' as UnitKind)],
    city: [this.unit?.city ?? '', Validators.maxLength(60)],
    nightStart: [this.unit?.nightStart ?? '22:00', Validators.required],
    nightEnd: [this.unit?.nightEnd ?? '05:00', Validators.required],
    requiredSkillIds: [this.post?.requiredSkillIds ?? []],
  });
  protected readonly c = this.form.controls;

  /** O nome só precisa ser único entre irmãos: toda garagem pode ter um setor Operação. */
  private siblingNames(): string[] {
    const { data, catalog } = this;
    const pick = (items: readonly { id: Id; name: string }[]) =>
      items.filter((i) => i.id !== data.item?.id).map((i) => i.name);
    switch (data.kind) {
      case 'units':
        return pick(catalog.units());
      case 'skills':
        return pick(catalog.skills());
      case 'sectors':
        return pick(
          catalog.sectors().filter((s) => s.unitId === (data.item?.unitId ?? data.parentId)),
        );
      case 'posts':
        return pick(
          catalog.posts().filter((p) => p.sectorId === (data.item?.sectorId ?? data.parentId)),
        );
    }
  }

  protected submit(): void {
    const { data, form, ref, records } = this;
    const value = form.getRawValue();
    const name = value.name.trim();
    switch (data.kind) {
      case 'units': {
        const { kind, city, nightStart, nightEnd } = value;
        const item = { name, kind, city: city.trim(), nightStart, nightEnd };
        return records.submit(form, ref, 'units', () => item, data.item?.id);
      }
      case 'skills':
        return records.submit(form, ref, 'skills', () => ({ name }), data.item?.id);
      case 'sectors': {
        const unitId = data.item?.unitId ?? data.parentId ?? '';
        return records.submit(form, ref, 'sectors', () => ({ name, unitId }), data.item?.id);
      }
      case 'posts': {
        const sectorId = data.item?.sectorId ?? data.parentId ?? '';
        const { requiredSkillIds } = value;
        return records.submit(
          form,
          ref,
          'posts',
          () => ({ name, sectorId, requiredSkillIds }),
          data.item?.id,
        );
      }
    }
  }
}
