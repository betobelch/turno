import { Component, inject } from '@angular/core';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { ShiftTemplate } from '../../domain/models';
import { minutesOf, workedMinutes } from '../../domain/time';
import { Dialogs } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icon';
import { Magnet } from '../../shared/ui/magnet';
import { Records } from './records';
import { ShiftForm } from './shift-form';

@Component({
  selector: 'tn-shifts',
  imports: [Icon, Magnet],
  template: `
    <div class="page-head">
      <p>{{ t('shifts.intro') }}</p>
      <button type="button" class="btn btn--primary" (click)="edit(null)">
        <tn-icon name="plus" />{{ t('shifts.new') }}
      </button>
    </div>
    <ul class="panel">
      @for (shift of catalog.shifts(); track shift.id) {
        <li>
          <tn-magnet [shift]="shift" />
          <div class="info">
            <strong>{{ shift.name }}</strong>
            <span class="soft">
              {{ t('shifts.worked', { hours: i18n.hours(workedMinutes(shift)) }) }},
              {{ t('shifts.break', { n: shift.breakMinutes }) }}
              @if (overnight(shift)) {
                , {{ t('shifts.overnight') }}
              }
            </span>
          </div>
          <span class="buttons">
            <button
              type="button"
              class="btn btn--quiet btn--icon"
              [attr.aria-label]="t('catalog.editItem', { name: shift.name })"
              (click)="edit(shift)"
            >
              <tn-icon name="pencil" />
            </button>
            <button
              type="button"
              class="btn btn--quiet btn--icon"
              [attr.aria-label]="t('catalog.deleteItem', { name: shift.name })"
              (click)="records.remove('shifts', shift.id, shift.name)"
            >
              <tn-icon name="trash-2" />
            </button>
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    li {
      display: grid;
      grid-template-columns: 9.5rem 1fr auto;
      align-items: center;
      gap: 0.5rem 1.25rem;
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border: 0;
    }
    .info {
      display: grid;
    }
    @media (max-width: 34rem) {
      li {
        grid-template-columns: 1fr auto;
      }
      .info {
        grid-column: 1 / -1;
        grid-row: 2;
      }
    }
  `,
})
export class Shifts {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly catalog = inject(CatalogStore);
  protected readonly records = inject(Records);
  private readonly dialogs = inject(Dialogs);
  protected readonly workedMinutes = workedMinutes;

  protected overnight(shift: ShiftTemplate): boolean {
    return minutesOf(shift.end) <= minutesOf(shift.start);
  }

  protected edit(shift: ShiftTemplate | null): void {
    this.dialogs.open(ShiftForm, shift);
  }
}
