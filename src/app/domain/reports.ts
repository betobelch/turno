import type { Assignment, Employee, Id, IsoDate, ShiftTemplate, SwapRequest, Unit } from './models';
import {
  DAY,
  dayNumber,
  daysBetween,
  minutesOf,
  overlapMinutes,
  shiftInterval,
  spanMinutes,
  workedMinutes,
} from './time';

export interface EmployeeReport {
  employee: Employee;
  shifts: number;
  workedMinutes: number;
  /** Tempo de relógio dentro da faixa noturna da unidade; o intervalo não é descontado. */
  nightMinutes: number;
  daysOff: number;
  swaps: number;
}

export function nightMinutes(
  date: IsoDate,
  shift: Pick<ShiftTemplate, 'start' | 'end'>,
  night: Pick<Unit, 'nightStart' | 'nightEnd'>,
): number {
  const interval = shiftInterval(date, shift);
  const length = spanMinutes({ start: night.nightStart, end: night.nightEnd });
  // A noite que começou na véspera também pode cobrir a madrugada do turno.
  return [-1, 0, 1].reduce((total, offset) => {
    const start = (dayNumber(date) + offset) * DAY + minutesOf(night.nightStart);
    return total + overlapMinutes(interval, { start, end: start + length });
  }, 0);
}

export function reportByEmployee(input: {
  from: IsoDate;
  to: IsoDate;
  employees: readonly Employee[];
  assignments: readonly Assignment[];
  shifts: ReadonlyMap<Id, ShiftTemplate>;
  swaps: readonly SwapRequest[];
  nightOf: (employee: Employee) => Pick<Unit, 'nightStart' | 'nightEnd'>;
}): EmployeeReport[] {
  const { from, to } = input;
  const inRange = (date: IsoDate) => date >= from && date <= to;
  const totalDays = daysBetween(from, to) + 1;
  return input.employees.map((employee) => {
    const own = input.assignments.filter((a) => a.employeeId === employee.id && inRange(a.date));
    const night = input.nightOf(employee);
    let worked = 0;
    let atNight = 0;
    for (const assignment of own) {
      const shift = input.shifts.get(assignment.shiftId);
      if (!shift) continue;
      worked += workedMinutes(shift);
      atNight += nightMinutes(assignment.date, shift, night);
    }
    return {
      employee,
      shifts: own.length,
      workedMinutes: worked,
      nightMinutes: atNight,
      daysOff: totalDays - new Set(own.map((a) => a.date)).size,
      swaps: input.swaps.filter(
        (s) =>
          s.status === 'approved' &&
          (s.requesterId === employee.id || s.colleagueId === employee.id) &&
          inRange(s.assignment.date),
      ).length,
    };
  });
}

/**
 * CSV com ponto e vírgula e BOM, que o Excel em português abre direto. Textos que começam
 * com = + - @ ganham um apóstrofo para não virarem fórmula.
 */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  const cell = (value: string | number) => {
    if (typeof value === 'number') return String(value).replace('.', ',');
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[";\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}
