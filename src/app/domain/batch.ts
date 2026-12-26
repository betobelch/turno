import { type ChangeSet, applyChange, placeChange } from './changes';
import type { Assignment, Id, IsoDate } from './models';
import type { RuleContext } from './rules/context';
import { checkPlacement } from './rules/engine';

export interface BatchResult {
  change: ChangeSet;
  placed: number;
  /** Turnos que alguma regra bloqueou e por isso ficaram de fora. */
  skipped: Assignment[];
}

/**
 * Preenche várias células de uma vez, em ordem de data, conferindo cada turno contra os que já
 * entraram. O que for bloqueado fica de fora, em vez de derrubar o lote inteiro.
 */
export function fillCells(
  context: RuleContext,
  assignments: readonly Assignment[],
  candidates: readonly Assignment[],
  clearing: readonly Id[] = [],
): BatchResult {
  let current = applyChange(assignments, { upserts: [], removals: [...clearing] });
  const accepted: Assignment[] = [];
  const skipped: Assignment[] = [];
  for (const candidate of [...candidates].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!checkPlacement(context, current, candidate).allowed) {
      skipped.push(candidate);
      continue;
    }
    current = applyChange(current, placeChange(current, [candidate]));
    accepted.push(candidate);
  }
  return {
    change: placeChange(assignments, accepted, clearing),
    placed: accepted.length,
    skipped,
  };
}

/** Turnos de algumas pessoas em um intervalo de datas. */
export function inRange(
  assignments: readonly Assignment[],
  employeeIds: ReadonlySet<Id>,
  from: IsoDate,
  to: IsoDate,
): Assignment[] {
  return assignments.filter((a) => employeeIds.has(a.employeeId) && a.date >= from && a.date <= to);
}
