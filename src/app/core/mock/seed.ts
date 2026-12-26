import {
  type Assignment,
  type AuditEntry,
  type CoverageNeed,
  type Employee,
  type Post,
  RULE_IDS,
  type RuleId,
  type RuleSetting,
  type Sector,
  type Severity,
  type ShiftTemplate,
  type Skill,
  type SwapRequest,
  type Unit,
  type WeekSchedule,
} from '../../domain/models';
import { applySwap } from '../../domain/rules/engine';
import { addDays, dayNumber, eachDay, weekStartOf, weekdayOf } from '../../domain/time';
import type { Catalog } from '../api/contracts';

export interface Database extends Catalog {
  assignments: Assignment[];
  weeks: WeekSchedule[];
  swaps: SwapRequest[];
  audit: AuditEntry[];
}

const RULE_DEFAULTS: Record<RuleId, [Severity, number | null]> = {
  minRest: ['block', 11],
  weeklyRest: ['block', 24],
  maxWeeklyHours: ['warn', 44],
  maxConsecutiveDays: ['block', 6],
  requiredSkill: ['block', null],
  unavailable: ['block', null],
};

/** Valores de exemplo. Cada empresa precisa validar os seus com o RH ou o jurídico. */
export function defaultRules(unitId: string): RuleSetting[] {
  return RULE_IDS.map((rule) => {
    const [severity, value] = RULE_DEFAULTS[rule];
    return { rule, unitId, enabled: true, severity, value };
  });
}

const units: Unit[] = [
  {
    id: 'norte',
    name: 'Garagem Norte',
    kind: 'garage',
    city: 'Ipê-Mirim',
    nightStart: '22:00',
    nightEnd: '05:00',
  },
  {
    id: 'sul',
    name: 'Garagem Sul',
    kind: 'garage',
    city: 'Ipê-Mirim',
    nightStart: '22:00',
    nightEnd: '05:00',
  },
];

const skills: Skill[] = [
  { id: 'cnh-d', name: 'Habilitação D' },
  { id: 'socorros', name: 'Primeiros socorros' },
  { id: 'diesel', name: 'Mecânica diesel' },
  { id: 'eletrica', name: 'Elétrica veicular' },
];

const shifts: ShiftTemplate[] = [
  {
    id: 'manha',
    name: 'Manhã',
    code: 'M',
    start: '06:00',
    end: '14:00',
    breakMinutes: 60,
    color: 'mustard',
  },
  {
    id: 'tarde',
    name: 'Tarde',
    code: 'T',
    start: '14:00',
    end: '22:00',
    breakMinutes: 60,
    color: 'terracotta',
  },
  {
    id: 'noite',
    name: 'Noite',
    code: 'N',
    start: '22:00',
    end: '06:00',
    breakMinutes: 60,
    color: 'slate',
  },
  {
    id: 'plantao',
    name: 'Plantão 12h',
    code: 'P',
    start: '07:00',
    end: '19:00',
    breakMinutes: 60,
    color: 'moss',
  },
];

const sectors: Sector[] = units.flatMap((unit) => [
  { id: `${unit.id}-operacao`, unitId: unit.id, name: 'Operação' },
  { id: `${unit.id}-manutencao`, unitId: unit.id, name: 'Manutenção' },
]);

const posts: Post[] = units.flatMap(({ id }) => [
  { id: `${id}-patio`, sectorId: `${id}-operacao`, name: 'Pátio', requiredSkillIds: ['cnh-d'] },
  { id: `${id}-portaria`, sectorId: `${id}-operacao`, name: 'Portaria', requiredSkillIds: [] },
  {
    id: `${id}-oficina`,
    sectorId: `${id}-manutencao`,
    name: 'Oficina',
    requiredSkillIds: ['diesel'],
  },
  { id: `${id}-lavagem`, sectorId: `${id}-manutencao`, name: 'Lavagem', requiredSkillIds: [] },
]);

/** Cargo, posto, turno, folgas da semana (0 é domingo) e habilidades. */
type Slot = [
  role: string,
  post: string,
  shift: string,
  off: number[] | 'even' | 'odd',
  skills: string[],
];

const OPERATION: Slot[] = [
  ['Manobrista', 'patio', 'manha', [6, 0], ['cnh-d', 'socorros']],
  ['Manobrista', 'patio', 'manha', [0, 1], ['cnh-d']],
  ['Manobrista', 'patio', 'manha', [2, 3], ['cnh-d']],
  ['Fiscal de pátio', 'patio', 'manha', [4, 5], ['cnh-d', 'socorros']],
  ['Manobrista', 'patio', 'tarde', [0, 1], ['cnh-d']],
  ['Manobrista', 'patio', 'tarde', [2, 3], ['cnh-d']],
  ['Fiscal de pátio', 'patio', 'tarde', [5, 6], ['cnh-d', 'socorros']],
  ['Manobrista', 'patio', 'noite', [5, 6], ['cnh-d']],
  ['Fiscal de pátio', 'patio', 'noite', [2, 3], ['cnh-d']],
  ['Porteiro', 'portaria', 'manha', [6, 0], []],
  ['Porteiro', 'portaria', 'plantao', 'even', ['socorros']],
  ['Porteiro', 'portaria', 'plantao', 'odd', []],
];

const MAINTENANCE: Slot[] = [
  ['Mecânico', 'oficina', 'manha', [6, 0], ['diesel', 'eletrica']],
  ['Mecânico', 'oficina', 'manha', [0, 1], ['diesel']],
  ['Mecânico', 'oficina', 'tarde', [6, 0], ['diesel']],
  ['Mecânico', 'oficina', 'tarde', [0, 1], ['diesel', 'socorros']],
  ['Mecânico', 'oficina', 'noite', [6, 0], ['diesel', 'eletrica']],
  ['Auxiliar de limpeza', 'lavagem', 'tarde', [6, 0], []],
  ['Auxiliar de limpeza', 'lavagem', 'tarde', [2, 3], []],
  ['Auxiliar de limpeza', 'lavagem', 'noite', [0, 1], ['socorros']],
];

// Nomes inventados. Qualquer semelhança é coincidência.
const NAMES =
  `Caio Nogueira|Lívia Prado|Davi Quintela|Rosana Freire|Emanuel Brito|Tainá Morais|Joel Sampaio|
Bruna Vidigal|Ítalo Ramos|Neusa Coutinho|Wagner Lira|Dalva Meireles|Renan Pacheco|Sílvia Arruda|Otto Farias|
Kelly Bastos|Murilo Seixas|Jandira Lopes|Breno Tavares|Célia Monteiro|Yuri Castanho|Marta Valadares|Ivo Peixoto|
Raíssa Dantas|Gilson Amaral|Noêmia Reis|Danilo Fontes|Patrícia Luz|Edson Carvalhal|Luana Siqueira|Tadeu Rocha|
Vânia Queiroz|Igor Benevides|Sueli Matos|Alan Portela|Cíntia Garrido|Heitor Nunes|Zilda Moreno|Fábio Leal|
Inês Alencar`
    .split('|')
    .map((name) => name.trim());

const DAY_OFF = (slot: Slot, date: string) =>
  Array.isArray(slot[3])
    ? slot[3].includes(weekdayOf(date))
    : dayNumber(date) % 2 === (slot[3] === 'even' ? 1 : 0);

/** Necessidades que batem com a tabela acima, agrupando os dias com a mesma quantidade. */
function buildNeeds(unitId: string, slots: Slot[]): CoverageNeed[] {
  const needs: CoverageNeed[] = [];
  for (const key of new Set(slots.map((s) => `${s[1]}|${s[2]}`))) {
    const [post, shiftId] = key.split('|') as [string, string];
    const team = slots.filter((s) => s[1] === post && s[2] === shiftId);
    const byQuantity = new Map<number, number[]>();
    for (const weekday of [1, 2, 3, 4, 5, 6, 0]) {
      const quantity = team.reduce(
        (n, s) => n + (Array.isArray(s[3]) ? Number(!s[3].includes(weekday)) : 0.5),
        0,
      );
      if (quantity) byQuantity.set(quantity, [...(byQuantity.get(quantity) ?? []), weekday]);
    }
    for (const [quantity, weekdays] of byQuantity) {
      needs.push({
        id: `n-${unitId}-${post}-${shiftId}-${quantity}`,
        postId: `${unitId}-${post}`,
        shiftId,
        weekdays,
        quantity,
        skillIds: post === 'patio' ? ['cnh-d'] : post === 'oficina' ? ['diesel'] : [],
      });
    }
  }
  return needs;
}

/**
 * Quatro semanas em torno de hoje: a anterior fechada, a atual e a próxima publicadas e um
 * rascunho com conflitos de propósito. A semana depois do rascunho fica vazia para montar.
 */
export function createSeed(today: string, now: string): Database {
  const week = weekStartOf(today);
  const draft = addDays(week, 14);
  const employees: Employee[] = [];
  const needs: CoverageNeed[] = [];
  let assignments: Assignment[] = [];

  for (const unit of units) {
    for (const [sector, slots] of [
      ['operacao', OPERATION],
      ['manutencao', MAINTENANCE],
    ] as const) {
      needs.push(...buildNeeds(unit.id, slots));
      slots.forEach((slot, index) => {
        const [role, post, shiftId, off, skillIds] = slot;
        const id = `${unit.id}-${sector}-${String(index + 1).padStart(2, '0')}`;
        const postId = `${unit.id}-${post}`;
        employees.push({
          id,
          name: NAMES[employees.length] ?? id,
          role,
          sectorId: `${unit.id}-${sector}`,
          defaultPostId: postId,
          weeklyHours: Array.isArray(off) ? 36 : 44,
          skillIds,
          fixedDaysOff: role === 'Porteiro' && Array.isArray(off) ? [0] : [],
          unavailabilities: [],
        });
        for (const date of eachDay(addDays(week, -7), addDays(draft, 6))) {
          if (DAY_OFF(slot, date)) continue;
          assignments.push({ id: `a-${id}-${date}`, employeeId: id, date, shiftId, postId });
        }
      });
    }
  }

  const find = (employeeId: string, date: string) =>
    assignments.find((a) => a.employeeId === employeeId && a.date === date) as Assignment;
  const put = (employeeId: string, date: string, shiftId: string, postId: string) => {
    assignments = assignments.filter((a) => a.employeeId !== employeeId || a.date !== date);
    assignments.push({ id: `a-${employeeId}-${date}`, employeeId, date, shiftId, postId });
  };
  const drop = (employeeId: string, date: string) => {
    assignments = assignments.filter((a) => a.employeeId !== employeeId || a.date !== date);
  };
  const op = (n: number) => `norte-operacao-${String(n).padStart(2, '0')}`;
  const south = (n: number) => `sul-operacao-${String(n).padStart(2, '0')}`;
  const nextWeek = addDays(week, 7);

  // Faltas de hoje, para o painel do dia ter o que mostrar em qualquer dia da semana.
  for (const unit of units) {
    const absent = assignments.find(
      (a) => a.date === today && a.postId === `${unit.id}-patio` && a.shiftId === 'tarde',
    );
    if (absent) drop(absent.employeeId, today);
  }

  // Conflitos do rascunho na Garagem Norte.
  put(op(1), addDays(draft, 2), 'tarde', 'norte-patio'); // tarde na quarta e manhã na quinta
  put(op(10), addDays(draft, 1), 'manha', 'norte-patio'); // porteiro sem habilitação D no pátio
  put(op(4), addDays(draft, 3), 'manha', 'norte-patio'); // sem folga na semana
  put(op(4), addDays(draft, 4), 'manha', 'norte-patio');
  drop(op(9), addDays(draft, 4)); // falta cobertura na noite de sexta
  // Turnos marcados dentro de um período bloqueado.
  (employees.find((e) => e.id === op(6)) as Employee).unavailabilities = [
    { id: 'i-1', from: addDays(draft, 5), to: addDays(draft, 18) },
  ];
  // E um na Garagem Sul.
  put(south(2), addDays(draft, 3), 'tarde', 'sul-patio');

  const swaps: SwapRequest[] = [];
  const request = (
    id: string,
    status: SwapRequest['status'],
    type: SwapRequest['type'],
    from: [string, string],
    to: [string, string | null] | null,
  ) => {
    const swap: SwapRequest = {
      id,
      type,
      requesterId: from[0],
      assignment: { ...find(...from) },
      colleagueId: to?.[0] ?? null,
      colleagueAssignment: to?.[1] ? { ...find(to[0], to[1]) } : null,
      status,
      createdAt: now,
    };
    swaps.push(swap);
    return swap;
  };
  const past = request(
    's-1',
    'approved',
    'swap',
    [op(2), addDays(week, -5)],
    [op(3), addDays(week, -1)],
  );
  assignments = applySwap(assignments, past);
  request('s-2', 'accepted', 'swap', [op(2), addDays(nextWeek, 2)], [op(3), addDays(nextWeek, 6)]);
  // Quem aceitou entra às 6h do dia seguinte: o motor de regras barra a aprovação.
  request('s-3', 'accepted', 'offer', [op(5), addDays(nextWeek, 4)], [op(4), null]);
  request('s-4', 'pending', 'offer', [op(8), addDays(nextWeek, 3)], null);
  request('s-5', 'pending', 'swap', [op(4), addDays(nextWeek, 6)], [op(1), addDays(nextWeek, 4)]);

  const sectorIds = sectors.map((s) => s.id);
  const weeks: WeekSchedule[] = sectorIds.flatMap((sectorId) => [
    { sectorId, weekStart: addDays(week, -7), status: 'closed' as const, version: 1 },
    { sectorId, weekStart: week, status: 'published' as const, version: 1 },
    { sectorId, weekStart: nextWeek, status: 'published' as const, version: 1 },
  ]);
  const audit: AuditEntry[] = weeks
    .filter((w) => w.sectorId === 'norte-operacao')
    .map((w, i) => ({
      id: `h-${i}`,
      at: now,
      actorName: 'Marina Teixeira',
      action: w.status === 'closed' ? 'week.closed' : 'week.published',
      sectorId: w.sectorId,
      subject: 'Operação',
      detail: '',
      date: w.weekStart,
      before: null,
      after: null,
    }));

  return structuredClone({
    units,
    sectors,
    posts,
    skills,
    employees,
    shifts,
    needs,
    rules: units.flatMap((u) => defaultRules(u.id)),
    assignments,
    weeks,
    swaps,
    audit,
  });
}
