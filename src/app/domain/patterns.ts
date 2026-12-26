import type { IsoDate } from './models';
import { addDays, eachDay } from './time';

/** Ciclos de trabalho e folga. 12x36 é um dia sim e um dia não com um turno de 12 horas. */
export const PATTERNS = {
  '5x2': { work: 5, off: 2 },
  '6x1': { work: 6, off: 1 },
  '12x36': { work: 1, off: 1 },
} as const;

export type PatternId = keyof typeof PATTERNS;

/** Dias trabalhados entre `from` e `to`. `offset` adianta o ciclo para escalonar as folgas. */
export function patternDays(pattern: PatternId, from: IsoDate, to: IsoDate, offset = 0): IsoDate[] {
  const { work, off } = PATTERNS[pattern];
  const cycle = work + off;
  return eachDay(from, to).filter((_, i) => (((i + offset) % cycle) + cycle) % cycle < work);
}

/** Leva um dia para a mesma posição da semana seguinte (ou de outra semana). */
export function shiftWeek(date: IsoDate, weeks = 1): IsoDate {
  return addDays(date, weeks * 7);
}
