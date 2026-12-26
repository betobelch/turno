import type { IsoDate, ShiftTemplate, TimeOfDay } from './models';

/**
 * Tempo de parede em minutos desde 1970-01-01T00:00, sem fuso. O dia de calendário é a
 * unidade da escala, então o resultado não muda com o fuso de quem está vendo.
 */
export interface Interval {
  start: number;
  end: number;
}

export const DAY = 1440;
const MS_PER_DAY = 86_400_000;

export function dayNumber(date: IsoDate): number {
  return Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY;
}

export function fromDayNumber(day: number): IsoDate {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, amount: number): IsoDate {
  return fromDayNumber(dayNumber(date) + amount);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return dayNumber(to) - dayNumber(from);
}

/** 0 é domingo e 6 é sábado. */
export function weekdayOf(date: IsoDate): number {
  return (((dayNumber(date) + 4) % 7) + 7) % 7;
}

/** Segunda-feira da semana da data. */
export function weekStartOf(date: IsoDate): IsoDate {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

export function eachDay(from: IsoDate, to: IsoDate): IsoDate[] {
  const length = Math.max(0, daysBetween(from, to) + 1);
  return Array.from({ length }, (_, i) => addDays(from, i));
}

export function monthRange(date: IsoDate): { from: IsoDate; to: IsoDate } {
  const [year = 1970, month = 1] = date.split('-').map(Number);
  const iso = (y: number, m: number, d: number) =>
    new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  return { from: iso(year, month - 1, 1), to: iso(year, month, 0) };
}

export function minutesOf(time: TimeOfDay): number {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
}

/** Duração do relógio, com o intervalo incluído. Início igual ao fim vale 24 horas. */
export function spanMinutes(shift: Pick<ShiftTemplate, 'start' | 'end'>): number {
  const span = minutesOf(shift.end) - minutesOf(shift.start);
  return span > 0 ? span : span + DAY;
}

export function workedMinutes(shift: ShiftTemplate): number {
  return spanMinutes(shift) - shift.breakMinutes;
}

export function shiftInterval(
  date: IsoDate,
  shift: Pick<ShiftTemplate, 'start' | 'end'>,
): Interval {
  const start = dayNumber(date) * DAY + minutesOf(shift.start);
  return { start, end: start + spanMinutes(shift) };
}

export function overlapMinutes(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/** Data e hora locais do navegador como dia de calendário e minuto absoluto. */
export function wallClock(now: Date): { date: IsoDate; minute: number; time: TimeOfDay } {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return { date, time, minute: dayNumber(date) * DAY + minutesOf(time) };
}
