import { Injectable, inject } from '@angular/core';
import { CatalogStore } from '../core/catalog.store';
import { I18n } from '../core/i18n/i18n';
import type { Violation } from '../domain/models';

/** Transforma um problema do motor de regras em frase, no idioma atual. */
@Injectable({ providedIn: 'root' })
export class ViolationText {
  private readonly i18n = inject(I18n);
  private readonly catalog = inject(CatalogStore);

  message(v: Violation): string {
    const { t, hours, date } = this.i18n;
    const measure = (value = 0) => (v.rule === 'maxConsecutiveDays' ? String(value) : hours(value));
    const day = (iso: string) => `${date(iso, 'weekdayShort')} ${date(iso, 'dayMonth')}`;
    return t(`rule.${v.rule}.message`, {
      actual: measure(v.actual),
      limit: measure(v.limit),
      day: day(v.date),
      other: day(v.otherDate ?? v.date),
      skills: (v.missingSkillIds ?? [])
        .map((id) => this.catalog.skillById().get(id)?.name ?? '?')
        .join(', '),
    });
  }
}
