import { ValidationErrors } from '@angular/forms';
import type { I18n } from '../../core/i18n/i18n';

/** Traduz o primeiro erro de um controle. Os validadores próprios ficam em shared/forms. */
export function errorMessage(i18n: I18n, errors: ValidationErrors): string {
  const [code, detail] = Object.entries(errors)[0] as [string, Record<string, number>];
  switch (code) {
    case 'required':
      return i18n.t('error.required');
    case 'min':
      return i18n.t('error.min', { min: detail['min'] ?? 0 });
    case 'max':
      return i18n.t('error.max', { max: detail['max'] ?? 0 });
    case 'maxlength':
      return i18n.t('error.maxlength', { max: detail['requiredLength'] ?? 0 });
    case 'duplicate':
      return i18n.t('error.duplicate');
    case 'sameTime':
      return i18n.t('error.sameTime');
    case 'breakTooLong':
      return i18n.t('error.breakTooLong');
    case 'dateOrder':
      return i18n.t('error.dateOrder');
    case 'dateRange': {
      const { from, to } = detail as unknown as { from: string; to: string };
      return i18n.t('error.dateRange', {
        from: i18n.date(from, 'dayMonth'),
        to: i18n.date(to, 'dayMonth'),
      });
    }
    case 'periodOverlap':
      return i18n.t('error.periodOverlap');
    case 'emptySelection':
      return i18n.t('error.emptySelection');
    default:
      return i18n.t('error.invalid');
  }
}
