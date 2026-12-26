import type { Assignment, Id, ShiftTemplate } from './models';
import { DAY, type Interval, shiftInterval } from './time';

export interface PresenceItem extends Interval {
  assignment: Assignment;
  shift: ShiftTemplate;
}

export interface Presence {
  working: PresenceItem[];
  /** Quem entra no próximo horário de início, dentro das próximas 24 horas. */
  next: PresenceItem[];
}

export function presenceAt(
  minute: number,
  assignments: readonly Assignment[],
  shifts: ReadonlyMap<Id, ShiftTemplate>,
): Presence {
  const items = assignments.flatMap((assignment) => {
    const shift = shifts.get(assignment.shiftId);
    return shift ? [{ assignment, shift, ...shiftInterval(assignment.date, shift) }] : [];
  });
  const upcoming = items.filter((i) => i.start > minute && i.start <= minute + DAY);
  const nextStart = Math.min(...upcoming.map((i) => i.start));
  return {
    working: items.filter((i) => i.start <= minute && minute < i.end),
    next: upcoming.filter((i) => i.start === nextStart),
  };
}
