import type { Assignment, Id, SwapRequest, Violation } from '../models';
import { type RuleContext, type TimelineItem, buildTimeline } from './context';
import { RULES } from './rules';

export function groupByEmployee(assignments: readonly Assignment[]): Map<Id, Assignment[]> {
  const groups = new Map<Id, Assignment[]>();
  for (const assignment of assignments) {
    const group = groups.get(assignment.employeeId);
    if (group) group.push(assignment);
    else groups.set(assignment.employeeId, [assignment]);
  }
  return groups;
}

function findOverlaps(employeeId: Id, timeline: readonly TimelineItem[]): Violation[] {
  const found: Violation[] = [];
  let latest: TimelineItem | undefined;
  for (const item of timeline) {
    if (latest && item.start < latest.end) {
      found.push({
        key: `overlap|${employeeId}|${latest.date}|${item.date}|${latest.start}|${item.start}`,
        rule: 'overlap',
        severity: 'block',
        employeeId,
        date: item.date,
        otherDate: latest.date,
        assignmentIds: [latest.assignment.id, item.assignment.id],
        excess: latest.end - item.start,
      });
    }
    if (!latest || item.end > latest.end) latest = item;
  }
  return found;
}

/** Todos os problemas de uma pessoa, dados os turnos dela. */
export function evaluateEmployee(
  context: RuleContext,
  employeeId: Id,
  assignments: readonly Assignment[],
): Violation[] {
  const employee = context.employees.get(employeeId);
  if (!employee) return [];
  const timeline = buildTimeline(context, assignments);
  const found = findOverlaps(employeeId, timeline);
  for (const setting of context.settingsFor(employee).values()) {
    found.push(...RULES[setting.rule]({ context, employee, timeline, setting }));
  }
  return found;
}

/** Todos os problemas da escala, na ordem em que aparecem nos dias. */
export function evaluateSchedule(
  context: RuleContext,
  assignments: readonly Assignment[],
): Violation[] {
  return [...groupByEmployee(assignments)]
    .flatMap(([employeeId, own]) => evaluateEmployee(context, employeeId, own))
    .sort((a, b) => a.date.localeCompare(b.date) || a.severity.localeCompare(b.severity));
}

/**
 * O que existe depois e não existia antes, ou ficou pior. Uma sequência de dias que só
 * encolheu muda de começo ou de fim, mas continua sendo o mesmo problema antigo.
 */
export function introduced(before: readonly Violation[], after: readonly Violation[]): Violation[] {
  const previous = new Map(before.map((v) => [v.key, v.excess]));
  const shrank = (v: Violation) =>
    v.rule === 'maxConsecutiveDays' &&
    before.some(
      (old) => old.rule === v.rule && v.assignmentIds.every((id) => old.assignmentIds.includes(id)),
    );
  return after.filter((v) => v.excess > (previous.get(v.key) ?? 0) && !shrank(v));
}

export interface ChangeCheck {
  allowed: boolean;
  violations: Violation[];
}

function toCheck(violations: Violation[]): ChangeCheck {
  return { allowed: violations.every((v) => v.severity !== 'block'), violations };
}

/** Compara a escala antes e depois e aponta só o que a mudança causou. */
export function checkChange(
  context: RuleContext,
  before: readonly Assignment[],
  after: readonly Assignment[],
  employeeIds: Iterable<Id>,
): ChangeCheck {
  const old = groupByEmployee(before);
  const next = groupByEmployee(after);
  return toCheck(
    [...new Set(employeeIds)].flatMap((id) =>
      introduced(
        evaluateEmployee(context, id, old.get(id) ?? []),
        evaluateEmployee(context, id, next.get(id) ?? []),
      ),
    ),
  );
}

/**
 * Pode soltar este turno aqui? Os turnos que já estão na célula são substituídos e `movingId`
 * é o turno que sai do lugar de origem. Problemas antigos não impedem a mudança.
 */
export function checkPlacement(
  context: RuleContext,
  assignments: readonly Assignment[],
  candidate: Assignment,
  movingId?: Id,
): ChangeCheck {
  const own = assignments.filter((a) => a.employeeId === candidate.employeeId);
  const after = own.filter((a) => a.date !== candidate.date && a.id !== movingId);
  return toCheck(
    introduced(
      evaluateEmployee(context, candidate.employeeId, own),
      evaluateEmployee(context, candidate.employeeId, [...after, candidate]),
    ),
  );
}

/** Aplica a troca aos turnos: cada turno muda de dono e mantém dia, horário e posto. */
export function applySwap(
  assignments: readonly Assignment[],
  swap: Pick<SwapRequest, 'requesterId' | 'assignment' | 'colleagueId' | 'colleagueAssignment'>,
): Assignment[] {
  const { colleagueId, assignment, colleagueAssignment, requesterId } = swap;
  if (!colleagueId) return [...assignments];
  return assignments.map((a) => {
    if (a.id === assignment.id) return { ...a, employeeId: colleagueId };
    if (a.id === colleagueAssignment?.id) return { ...a, employeeId: requesterId };
    return a;
  });
}

/** Valida a troca para as duas pessoas ao mesmo tempo. */
export function checkSwap(
  context: RuleContext,
  assignments: readonly Assignment[],
  swap: Pick<SwapRequest, 'requesterId' | 'assignment' | 'colleagueId' | 'colleagueAssignment'>,
): ChangeCheck {
  return checkChange(
    context,
    assignments,
    applySwap(assignments, swap),
    swap.colleagueId ? [swap.requesterId, swap.colleagueId] : [],
  );
}
