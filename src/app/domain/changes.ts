import type { Assignment, Id } from './models';

/** Uma edição da escala: o que gravar e o que remover. Desfazer é aplicar o inverso. */
export interface ChangeSet {
  upserts: Assignment[];
  removals: Id[];
}

export function applyChange(assignments: readonly Assignment[], change: ChangeSet): Assignment[] {
  const touched = new Set([...change.removals, ...change.upserts.map((a) => a.id)]);
  return [...assignments.filter((a) => !touched.has(a.id)), ...change.upserts];
}

/** Turnos que a edição toca, como estavam e como ficam. */
export function touchedBy(assignments: readonly Assignment[], change: ChangeSet): Assignment[] {
  const ids = new Set([...change.removals, ...change.upserts.map((a) => a.id)]);
  return [...assignments.filter((a) => ids.has(a.id)), ...change.upserts];
}

export function invertChange(assignments: readonly Assignment[], change: ChangeSet): ChangeSet {
  const touched = new Set([...change.removals, ...change.upserts.map((a) => a.id)]);
  const previous = assignments.filter((a) => touched.has(a.id));
  const existed = new Set(previous.map((a) => a.id));
  return {
    upserts: previous,
    removals: change.upserts.map((a) => a.id).filter((id) => !existed.has(id)),
  };
}

/** Coloca turnos nas células, substituindo o que estiver nelas. */
export function placeChange(
  assignments: readonly Assignment[],
  placed: readonly Assignment[],
  removed: readonly Id[] = [],
): ChangeSet {
  const cells = new Set(placed.map((a) => `${a.employeeId}|${a.date}`));
  const placedIds = new Set(placed.map((a) => a.id));
  const replaced = assignments
    .filter((a) => cells.has(`${a.employeeId}|${a.date}`) && !placedIds.has(a.id))
    .map((a) => a.id);
  return {
    upserts: [...placed],
    removals: [...new Set([...removed.filter((id) => !placedIds.has(id)), ...replaced])],
  };
}

export function isEmpty(change: ChangeSet): boolean {
  return change.upserts.length === 0 && change.removals.length === 0;
}
