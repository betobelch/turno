import type {
  Assignment,
  Employee,
  Id,
  IsoDate,
  Post,
  RuleId,
  RuleSetting,
  Sector,
  ShiftTemplate,
  Violation,
} from '../models';
import { type Interval, shiftInterval } from '../time';

export interface RuleData {
  employees: readonly Employee[];
  shifts: readonly ShiftTemplate[];
  posts: readonly Post[];
  sectors: readonly Sector[];
  rules: readonly RuleSetting[];
}

/** Os cadastros indexados. Criado uma vez e reaproveitado em todas as avaliações. */
export interface RuleContext {
  employees: ReadonlyMap<Id, Employee>;
  shifts: ReadonlyMap<Id, ShiftTemplate>;
  posts: ReadonlyMap<Id, Post>;
  settingsFor(employee: Employee): ReadonlyMap<RuleId, RuleSetting>;
}

export function createContext(data: RuleData): RuleContext {
  const byUnit = new Map<Id, Map<RuleId, RuleSetting>>();
  for (const setting of data.rules) {
    if (!setting.enabled) continue;
    const unit = byUnit.get(setting.unitId) ?? new Map<RuleId, RuleSetting>();
    unit.set(setting.rule, setting);
    byUnit.set(setting.unitId, unit);
  }
  const unitOfSector = new Map(data.sectors.map((s) => [s.id, s.unitId]));
  const none: ReadonlyMap<RuleId, RuleSetting> = new Map();
  return {
    employees: new Map(data.employees.map((e) => [e.id, e])),
    shifts: new Map(data.shifts.map((s) => [s.id, s])),
    posts: new Map(data.posts.map((p) => [p.id, p])),
    settingsFor: (employee) => byUnit.get(unitOfSector.get(employee.sectorId) ?? '') ?? none,
  };
}

/** Um turno atribuído já com o modelo e o intervalo absoluto. */
export interface TimelineItem extends Interval {
  assignment: Assignment;
  shift: ShiftTemplate;
  date: IsoDate;
}

/** Os turnos de uma pessoa em ordem de início. */
export function buildTimeline(
  context: RuleContext,
  assignments: readonly Assignment[],
): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const assignment of assignments) {
    const shift = context.shifts.get(assignment.shiftId);
    if (!shift) continue;
    items.push({
      assignment,
      shift,
      date: assignment.date,
      ...shiftInterval(assignment.date, shift),
    });
  }
  return items.sort((a, b) => a.start - b.start || a.end - b.end);
}

export interface RuleInput {
  context: RuleContext;
  employee: Employee;
  timeline: readonly TimelineItem[];
  setting: RuleSetting;
}

export type Rule = (input: RuleInput) => Violation[];
