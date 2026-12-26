import { AbstractControl, FormGroup, ValidatorFn } from '@angular/forms';
import { spanMinutes } from '../../domain/time';

const text = (value: unknown) =>
  String(value ?? '')
    .trim()
    .toLocaleLowerCase();

/** Texto sem espaços sobrando não pode ser vazio. */
export const requiredText: ValidatorFn = (control) =>
  text(control.value) ? null : { required: true };

/** Recusa um valor que já existe na lista, sem diferenciar maiúsculas. */
export function unique(taken: readonly string[]): ValidatorFn {
  const used = new Set(taken.map(text));
  return (control) => (used.has(text(control.value)) ? { duplicate: true } : null);
}

export const atLeastOne: ValidatorFn = (control) =>
  (control.value as unknown[]).length ? null : { emptySelection: true };

const sibling = (control: AbstractControl, name: string) =>
  control.parent?.get(name)?.value as string | undefined;

/** Fica no campo de fim: 06:00 às 06:00 seria um turno de 24 horas sem querer. */
export const endDiffersFromStart: ValidatorFn = (control) =>
  control.value && control.value === sibling(control, 'start') ? { sameTime: true } : null;

/** Fica no campo de intervalo. */
export const breakFitsShift: ValidatorFn = (control) => {
  const start = sibling(control, 'start');
  const end = sibling(control, 'end');
  return start && end && Number(control.value) >= spanMinutes({ start, end })
    ? { breakTooLong: true }
    : null;
};

/** Fica no campo `to` de um período. */
export const endsAfterStart: ValidatorFn = (control) => {
  const from = sibling(control, 'from');
  return from && control.value && control.value < from ? { dateOrder: true } : null;
};

export function dateBetween(min: string, max: string): ValidatorFn {
  return ({ value }) =>
    value && (value < min || value > max) ? { dateRange: { from: min, to: max } } : null;
}

interface PeriodValue {
  from: string;
  to: string;
}

/** Fica no campo `from` e compara o período com os outros da mesma lista. */
export const noPeriodOverlap: ValidatorFn = (control) => {
  const group = control.parent as FormGroup | null;
  const list = group?.parent;
  if (!group || !list) return null;
  const own = group.getRawValue() as PeriodValue;
  const others = Object.values(list.controls).filter((c) => c !== group);
  const clash = others.some((other) => {
    const { from, to } = (other as FormGroup).getRawValue() as PeriodValue;
    return from && to && own.from && own.to && own.from <= to && from <= own.to;
  });
  return clash ? { periodOverlap: true } : null;
};
