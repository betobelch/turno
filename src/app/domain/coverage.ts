import type { Assignment, CoverageNeed, Employee, Id, IsoDate } from './models';
import { weekdayOf } from './time';

export interface NeedCoverage {
  need: CoverageNeed;
  /** Escalados no posto e no turno que têm as habilidades pedidas. */
  scheduled: number;
}

export interface ShiftCoverage {
  shiftId: Id;
  needed: number;
  /** Vagas preenchidas. A sobra de um posto não esconde a falta de outro. */
  filled: number;
  missing: number;
  extra: number;
  needs: NeedCoverage[];
}

export function coverageOn(
  date: IsoDate,
  needs: readonly CoverageNeed[],
  assignments: readonly Assignment[],
  employees: ReadonlyMap<Id, Employee>,
): ShiftCoverage[] {
  const weekday = weekdayOf(date);
  const today = assignments.filter((a) => a.date === date);
  const byShift = new Map<Id, ShiftCoverage>();
  for (const need of needs) {
    if (!need.weekdays.includes(weekday)) continue;
    const scheduled = today.filter(
      (a) =>
        a.shiftId === need.shiftId &&
        a.postId === need.postId &&
        need.skillIds.every((id) => employees.get(a.employeeId)?.skillIds.includes(id)),
    ).length;
    const total = byShift.get(need.shiftId) ?? {
      shiftId: need.shiftId,
      needed: 0,
      filled: 0,
      missing: 0,
      extra: 0,
      needs: [],
    };
    total.needed += need.quantity;
    total.filled += Math.min(scheduled, need.quantity);
    total.missing += Math.max(0, need.quantity - scheduled);
    total.extra += Math.max(0, scheduled - need.quantity);
    total.needs.push({ need, scheduled });
    byShift.set(need.shiftId, total);
  }
  return [...byShift.values()];
}
