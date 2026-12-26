import type { Assignment, Employee, RuleSetting, ShiftTemplate } from '../models';
import { type RuleData, createContext } from '../rules/context';

export const shifts: ShiftTemplate[] = [
  {
    id: 'M',
    name: 'Manhã',
    code: 'M',
    start: '06:00',
    end: '14:00',
    breakMinutes: 60,
    color: 'mustard',
  },
  {
    id: 'T',
    name: 'Tarde',
    code: 'T',
    start: '14:00',
    end: '22:00',
    breakMinutes: 60,
    color: 'terracotta',
  },
  {
    id: 'N',
    name: 'Noite',
    code: 'N',
    start: '22:00',
    end: '06:00',
    breakMinutes: 60,
    color: 'slate',
  },
  {
    id: 'P',
    name: 'Plantão',
    code: 'P',
    start: '07:00',
    end: '19:00',
    breakMinutes: 60,
    color: 'moss',
  },
];

export function employee(id: string, changes: Partial<Employee> = {}): Employee {
  return {
    id,
    name: id,
    role: 'Fiscal',
    sectorId: 'setor',
    defaultPostId: 'portaria',
    weeklyHours: 44,
    skillIds: [],
    fixedDaysOff: [],
    unavailabilities: [],
    ...changes,
  };
}

export const rules: RuleSetting[] = [
  { rule: 'minRest', unitId: 'u', enabled: true, severity: 'block', value: 11 },
  { rule: 'weeklyRest', unitId: 'u', enabled: true, severity: 'block', value: 24 },
  { rule: 'maxWeeklyHours', unitId: 'u', enabled: true, severity: 'warn', value: 44 },
  { rule: 'maxConsecutiveDays', unitId: 'u', enabled: true, severity: 'block', value: 6 },
  { rule: 'requiredSkill', unitId: 'u', enabled: true, severity: 'block', value: null },
  { rule: 'unavailable', unitId: 'u', enabled: true, severity: 'block', value: null },
];

export function data(changes: Partial<RuleData> = {}): RuleData {
  return {
    employees: [employee('ana'), employee('bia')],
    shifts,
    sectors: [{ id: 'setor', unitId: 'u', name: 'Operação' }],
    posts: [
      { id: 'portaria', sectorId: 'setor', name: 'Portaria', requiredSkillIds: [] },
      { id: 'patio', sectorId: 'setor', name: 'Pátio', requiredSkillIds: ['cnh-d'] },
    ],
    rules,
    ...changes,
  };
}

/** Contexto só com as regras citadas, para cada teste olhar uma coisa por vez. */
export function only(...ids: RuleSetting['rule'][]) {
  return createContext(data({ rules: rules.filter((r) => ids.includes(r.rule)) }));
}

export function work(
  employeeId: string,
  date: string,
  shiftId = 'M',
  postId = 'portaria',
): Assignment {
  return { id: `${employeeId}-${date}-${shiftId}`, employeeId, date, shiftId, postId };
}
