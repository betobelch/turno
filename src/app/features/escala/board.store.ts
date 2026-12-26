import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  type MonoTypeOperatorFunction,
  type Observable,
  Subject,
  catchError,
  combineLatest,
  firstValueFrom,
  map,
  of,
  retry,
  startWith,
  switchMap,
  tap,
  throwError,
  timer,
} from 'rxjs';
import { Api } from '../../core/api/api';
import type { ScheduleResponse, WeekRef } from '../../core/api/contracts';
import { CatalogStore } from '../../core/catalog.store';
import { Clock } from '../../core/clock';
import { errorCode, errorText } from '../../core/http/interceptors';
import { I18n } from '../../core/i18n/i18n';
import { fillCells, inRange } from '../../domain/batch';
import {
  type ChangeSet,
  applyChange,
  invertChange,
  isEmpty,
  placeChange,
  touchedBy,
} from '../../domain/changes';
import { type ShiftCoverage, coverageOn } from '../../domain/coverage';
import type {
  Assignment,
  Employee,
  Id,
  IsoDate,
  Post,
  ScheduleStatus,
  ShiftTemplate,
  Violation,
  WeekSchedule,
} from '../../domain/models';
import { type PatternId, patternDays, shiftWeek } from '../../domain/patterns';
import { type ChangeCheck, checkPlacement, evaluateSchedule } from '../../domain/rules/engine';
import {
  addDays,
  eachDay,
  monthRange,
  weekStartOf,
  weekdayOf,
  workedMinutes,
} from '../../domain/time';
import { Toasts } from '../../shared/ui/toasts';

export type BoardView = 'week' | 'month';

/** Tudo o que define o recorte do quadro. Vive na URL. */
export interface BoardQuery {
  unitId: Id;
  sectorId: Id;
  role: string;
  skillId: Id;
  view: BoardView;
  date: IsoDate;
}

export interface CellItem {
  assignment: Assignment;
  shift: ShiftTemplate;
  post: Post | undefined;
}

export interface CellView {
  key: string;
  employeeId: Id;
  date: IsoDate;
  items: CellItem[];
  unavailable: boolean;
  locked: boolean;
  violations: Violation[];
}

export interface RowView {
  employee: Employee;
  minutes: number;
  cells: CellView[];
}

export interface DayView {
  date: IsoDate;
  today: boolean;
  weekend: boolean;
  coverage: ShiftCoverage[];
}

/** O ímã na mão: um turno novo da calha ou um que já está no quadro. */
export interface Held {
  shiftId: Id;
  /** Vazio usa o posto habitual de cada pessoa. */
  postId: Id;
  origin: Assignment | null;
  copy: boolean;
}

interface Edit {
  forward: ChangeSet;
  backward: ChangeSet;
}

export const cellKey = (employeeId: Id, date: IsoDate) => `${employeeId}|${date}`;

const EMPTY: ScheduleResponse = { assignments: [], weeks: [] };
/** Dias lidos além do que aparece: as regras olham para antes e depois da semana. */
const MARGIN = 14;

const weekKey = (week: Pick<WeekSchedule, 'sectorId' | 'weekStart'>) =>
  `${week.sectorId}|${week.weekStart}`;

/** Uma por setor e semana. As respostas podem chegar fora de ordem: vale a maior versão. */
function newestWeeks(weeks: readonly WeekSchedule[]): WeekSchedule[] {
  const newest = new Map<string, WeekSchedule>();
  for (const week of weeks) {
    const known = newest.get(weekKey(week));
    if (!known || week.version >= known.version) newest.set(weekKey(week), week);
  }
  return [...newest.values()];
}

const isTransient = (error: unknown) => {
  const code = errorCode(error);
  return code === null || code === 'simulated';
};

/** Falha de rede tenta de novo com espera crescente. Recusa do servidor não. */
function retryTransient<T>(): MonoTypeOperatorFunction<T> {
  return retry({
    count: 2,
    delay: (error, attempt) =>
      isTransient(error) ? timer(300 * 2 ** attempt) : throwError(() => error),
  });
}

/**
 * Estado do quadro. A escala visível é o que veio do servidor mais as edições que ainda estão
 * na fila: a tela responde na hora e nada se perde se a rede falhar.
 */
@Injectable()
export class BoardStore {
  private readonly api = inject(Api);
  private readonly catalog = inject(CatalogStore);
  private readonly clock = inject(Clock);
  private readonly toasts = inject(Toasts);
  private readonly i18n = inject(I18n);

  readonly query = signal<BoardQuery | null>(null);
  readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly loaded = signal<ScheduleResponse>(EMPTY);
  private readonly queue = signal<readonly ChangeSet[]>([]);
  private readonly undoStack = signal<readonly Edit[]>([]);
  private readonly redoStack = signal<readonly Edit[]>([]);
  readonly saving = signal(false);
  readonly saveFailed = signal(false);

  readonly pendingSaves = computed(() => this.queue().length);
  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);

  // Recorte ------------------------------------------------------------------------------------

  readonly range = computed(() => {
    const { view, date } = this.query() ?? { view: 'week', date: this.clock.today() };
    if (view === 'month') return monthRange(date);
    const from = weekStartOf(date);
    return { from, to: addDays(from, 6) };
  });

  /** Dias que estão na memória. Ações em lote não passam daqui. */
  readonly loadedRange = computed(() => {
    const { from, to } = this.range();
    return { from: addDays(from, -MARGIN), to: addDays(to, MARGIN) };
  });

  readonly sectors = computed(() => {
    const query = this.query();
    return this.catalog
      .ownSectors()
      .filter((s) => s.unitId === query?.unitId)
      .filter((s) => !query?.sectorId || s.id === query.sectorId);
  });
  private readonly sectorIds = computed(() => new Set(this.sectors().map((s) => s.id)));

  readonly posts = computed(() =>
    this.catalog.posts().filter((p) => this.sectorIds().has(p.sectorId)),
  );

  readonly employees = computed(() => {
    const query = this.query();
    return this.catalog
      .employees()
      .filter(
        (e) =>
          this.sectorIds().has(e.sectorId) &&
          (!query?.role || e.role === query.role) &&
          (!query?.skillId || e.skillIds.includes(query.skillId)),
      );
  });

  /** Cargos das pessoas dos setores visíveis, para o filtro. */
  readonly roles = computed(() =>
    [
      ...new Set(
        this.catalog
          .employees()
          .filter((e) => this.sectorIds().has(e.sectorId))
          .map((e) => e.role),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );

  // Escala -------------------------------------------------------------------------------------

  readonly assignments = computed(() =>
    this.queue().reduce<Assignment[]>(applyChange, this.loaded().assignments),
  );

  private readonly byCell = computed(() => {
    const cells = new Map<string, Assignment[]>();
    for (const assignment of this.assignments()) {
      const key = cellKey(assignment.employeeId, assignment.date);
      const items = cells.get(key);
      if (items) items.push(assignment);
      else cells.set(key, [assignment]);
    }
    return cells;
  });

  private readonly allViolations = computed(() =>
    evaluateSchedule(this.catalog.ruleContext(), this.assignments()),
  );

  /** Problemas das pessoas e dos dias que estão na tela. */
  readonly violations = computed(() => {
    const { from, to } = this.range();
    const people = new Set(this.employees().map((e) => e.id));
    return this.allViolations().filter(
      (v) => v.date >= from && v.date <= to && people.has(v.employeeId),
    );
  });

  readonly days = computed<DayView[]>(() => {
    const { from, to } = this.range();
    const today = this.clock.today();
    const posts = new Set(this.posts().map((p) => p.id));
    const needs = this.catalog.needs().filter((n) => posts.has(n.postId));
    const order = new Map(this.catalog.shifts().map((s, i) => [s.id, i]));
    return eachDay(from, to).map((date) => ({
      date,
      today: date === today,
      weekend: weekdayOf(date) % 6 === 0,
      coverage: coverageOn(date, needs, this.assignments(), this.catalog.employeeById()).sort(
        (a, b) => (order.get(a.shiftId) ?? 0) - (order.get(b.shiftId) ?? 0),
      ),
    }));
  });

  readonly rows = computed<RowView[]>(() => {
    const violations = new Map<string, Violation[]>();
    for (const violation of this.violations()) {
      const key = cellKey(violation.employeeId, violation.date);
      violations.set(key, [...(violations.get(key) ?? []), violation]);
    }
    const shifts = this.catalog.shiftById();
    const posts = this.catalog.postById();
    const dates = this.days().map((d) => d.date);
    return this.employees().map((employee) => {
      let minutes = 0;
      const cells = dates.map((date): CellView => {
        const key = cellKey(employee.id, date);
        const items = (this.byCell().get(key) ?? []).flatMap((assignment) => {
          const shift = shifts.get(assignment.shiftId);
          return shift ? [{ assignment, shift, post: posts.get(assignment.postId) }] : [];
        });
        for (const { shift } of items) minutes += workedMinutes(shift);
        return {
          key,
          employeeId: employee.id,
          date,
          items,
          unavailable: isUnavailable(employee, date),
          locked: this.statusAt(employee.sectorId, date) === 'closed',
          violations: violations.get(key) ?? [],
        };
      });
      return { employee, minutes, cells };
    });
  });

  // Situação da semana -------------------------------------------------------------------------

  private readonly weeks = computed(() => new Map(this.loaded().weeks.map((w) => [weekKey(w), w])));

  private weekRef(sectorId: Id, weekStart: IsoDate): WeekRef {
    const version = this.weeks().get(weekKey({ sectorId, weekStart }))?.version ?? null;
    return { sectorId, weekStart, version };
  }

  statusAt(sectorId: Id, date: IsoDate): ScheduleStatus {
    return this.weeks().get(weekKey({ sectorId, weekStart: weekStartOf(date) }))?.status ?? 'draft';
  }

  readonly boardStatus = computed<ScheduleStatus | 'mixed'>(() => {
    const { from } = this.range();
    const all = new Set(this.sectors().map((s) => this.statusAt(s.id, from)));
    const [only] = all;
    return all.size === 1 && only ? only : 'mixed';
  });

  sectorsIn(status: ScheduleStatus): Id[] {
    const { from } = this.range();
    return this.sectors()
      .map((s) => s.id)
      .filter((id) => this.statusAt(id, from) === status);
  }

  /** Bloqueios que impedem publicar, mesmo de pessoas escondidas pelos filtros. */
  blocksIn(sectorIds: readonly Id[]): Violation[] {
    const { from, to } = this.range();
    const people = this.catalog.employeeById();
    return this.allViolations().filter(
      (v) =>
        v.severity === 'block' &&
        v.date >= from &&
        v.date <= to &&
        sectorIds.includes(people.get(v.employeeId)?.sectorId ?? ''),
    );
  }

  // Leitura ------------------------------------------------------------------------------------

  private readonly reloads = new Subject<void>();
  /** Gravações que terminaram enquanto uma leitura estava no ar: a resposta pode não tê-las. */
  private savedWhileLoading: ChangeSet[] = [];
  private weeksWhileLoading: WeekSchedule[] = [];

  constructor() {
    const window = computed(
      () => {
        const query = this.query();
        return query ? { unitId: query.unitId, ...this.loadedRange() } : null;
      },
      // Mudar um filtro não lê a escala de novo.
      { equal: (a, b) => a?.unitId === b?.unitId && a?.from === b?.from && a?.to === b?.to },
    );
    combineLatest([toObservable(window), this.reloads.pipe(startWith(undefined))])
      .pipe(
        tap(() => {
          this.status.set('loading');
          this.savedWhileLoading = [];
          this.weeksWhileLoading = [];
        }),
        // Trocar de semana depressa cancela a leitura anterior.
        switchMap(([params]) =>
          params
            ? this.api.schedule(params).pipe(
                map((data) => ({ data })),
                catchError(() => of({ data: null })),
              )
            : of(),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ data }) => {
        if (!data) {
          this.status.set('failed');
          return;
        }
        const assignments = this.savedWhileLoading.reduce<Assignment[]>(
          applyChange,
          data.assignments,
        );
        this.loaded.set({
          assignments,
          weeks: newestWeeks([...data.weeks, ...this.weeksWhileLoading]),
        });
        this.status.set('ready');
      });
  }

  reload(): void {
    this.reloads.next();
  }

  // Edição -------------------------------------------------------------------------------------

  candidate(held: Held, employeeId: Id, date: IsoDate): Assignment | null {
    const employee = this.catalog.employeeById().get(employeeId);
    if (!employee) return null;
    const post = this.catalog.postById().get(held.postId);
    return {
      id: held.origin && !held.copy ? held.origin.id : 'novo',
      employeeId,
      date,
      shiftId: held.shiftId,
      // O posto só acompanha o turno dentro do mesmo setor.
      postId: post?.sectorId === employee.sectorId ? post.id : employee.defaultPostId,
    };
  }

  isLocked(employeeId: Id, date: IsoDate): boolean {
    const sectorId = this.catalog.employeeById().get(employeeId)?.sectorId ?? '';
    return this.statusAt(sectorId, date) === 'closed';
  }

  /** Nulo quando a semana está fechada. */
  check(held: Held, employeeId: Id, date: IsoDate): ChangeCheck | null {
    const candidate = this.candidate(held, employeeId, date);
    if (!candidate || this.status() !== 'ready' || this.isLocked(employeeId, date)) return null;
    const movingId = held.copy ? undefined : held.origin?.id;
    return checkPlacement(this.catalog.ruleContext(), this.assignments(), candidate, movingId);
  }

  /** O parecer do servidor. Nulo se ele não respondeu ou se ainda não conhece o que está na tela. */
  validate(held: Held, employeeId: Id, date: IsoDate): Observable<ChangeCheck | null> {
    const candidate = this.candidate(held, employeeId, date);
    if (!candidate || this.pendingSaves() || !this.check(held, employeeId, date)) return of(null);
    return this.api
      .validateChange(placeChange(this.assignments(), [candidate]))
      .pipe(catchError(() => of(null)));
  }

  /** Devolve o turno colocado, ou nulo se uma regra impediu. */
  place(held: Held, employeeId: Id, date: IsoDate): Assignment | null {
    const candidate = this.candidate(held, employeeId, date);
    if (!candidate || !this.check(held, employeeId, date)?.allowed) return null;
    const moving = held.origin && !held.copy;
    const placed = moving ? candidate : { ...candidate, id: crypto.randomUUID() };
    const same = moving && held.origin && JSON.stringify(held.origin) === JSON.stringify(placed);
    if (!same) this.commit(placeChange(this.assignments(), [placed]));
    return placed;
  }

  removeCells(keys: Iterable<string>): number {
    const removals = [...keys].flatMap((key) =>
      (this.byCell().get(key) ?? [])
        .filter((a) => !this.isLocked(a.employeeId, a.date))
        .map((a) => a.id),
    );
    this.commit({ upserts: [], removals });
    return removals.length;
  }

  fillSelection(shiftId: Id, postId: Id, keys: Iterable<string>): void {
    const held: Held = { shiftId, postId, origin: null, copy: false };
    const candidates = [...keys].flatMap((key) => {
      const [employeeId = '', date = ''] = key.split('|');
      const candidate = this.candidate(held, employeeId, date);
      return candidate ? [candidate] : [];
    });
    this.commitBatch(candidates, []);
  }

  /** Turnos que a cópia substituiria na semana seguinte. */
  nextWeekCount(employeeIds: readonly Id[]): number {
    const { from, to } = this.range();
    return inRange(this.assignments(), new Set(employeeIds), shiftWeek(from), shiftWeek(to)).length;
  }

  copyWeek(employeeIds: readonly Id[]): void {
    const { from, to } = this.range();
    const people = new Set(employeeIds);
    const source = inRange(this.assignments(), people, from, to);
    const replaced = inRange(this.assignments(), people, shiftWeek(from), shiftWeek(to));
    this.commitBatch(
      source.map((a) => ({ ...a, date: shiftWeek(a.date) })),
      replaced,
    );
  }

  applyPattern(options: {
    employeeIds: readonly Id[];
    pattern: PatternId;
    shiftId: Id;
    from: IsoDate;
    to: IsoDate;
    stagger: boolean;
  }): void {
    const { employeeIds, pattern, shiftId, from, to, stagger } = options;
    const held: Held = { shiftId, postId: '', origin: null, copy: false };
    const candidates = employeeIds.flatMap((id, index) =>
      patternDays(pattern, from, to, stagger ? index : 0).flatMap(
        (date) => this.candidate(held, id, date) ?? [],
      ),
    );
    this.commitBatch(candidates, inRange(this.assignments(), new Set(employeeIds), from, to));
  }

  private commitBatch(candidates: readonly Assignment[], clearing: readonly Assignment[]): void {
    const open = (a: Assignment) => !this.isLocked(a.employeeId, a.date);
    const result = fillCells(
      this.catalog.ruleContext(),
      this.assignments(),
      candidates.filter(open).map((a) => ({ ...a, id: crypto.randomUUID() })),
      clearing.filter(open).map((a) => a.id),
    );
    this.commit(result.change);
    const placed = this.i18n.plural('board.batchPlaced', result.placed);
    const skipped = result.skipped.length + candidates.length - candidates.filter(open).length;
    if (skipped) {
      this.toasts.show(`${placed} ${this.i18n.plural('board.batchSkipped', skipped)}`, 'warn');
    } else {
      this.toasts.show(placed);
    }
  }

  private commit(forward: ChangeSet): void {
    if (isEmpty(forward)) return;
    const edit = { forward, backward: invertChange(this.assignments(), forward) };
    this.undoStack.update((stack) => [...stack, edit].slice(-100));
    this.redoStack.set([]);
    this.enqueue(forward);
  }

  undo(): boolean {
    const edit = this.undoStack().at(-1);
    if (!edit) return false;
    this.undoStack.update((stack) => stack.slice(0, -1));
    this.redoStack.update((stack) => [...stack, edit]);
    this.enqueue(edit.backward);
    return true;
  }

  redo(): boolean {
    const edit = this.redoStack().at(-1);
    if (!edit) return false;
    this.redoStack.update((stack) => stack.slice(0, -1));
    this.undoStack.update((stack) => [...stack, edit]);
    this.enqueue(edit.forward);
    return true;
  }

  // Gravação -----------------------------------------------------------------------------------

  private enqueue(change: ChangeSet): void {
    this.queue.update((queue) => [...queue, change]);
    void this.flush();
  }

  private flushing: Promise<void> | null = null;

  /** Grava uma edição por vez, na ordem em que foram feitas. */
  flush(): Promise<void> {
    this.flushing ??= this.saveQueue().finally(() => (this.flushing = null));
    return this.flushing;
  }

  /** As semanas que a edição toca, com a versão lida: é assim que o servidor nota um conflito. */
  private weeksOf(change: ChangeSet): WeekRef[] {
    const refs = new Map<string, WeekRef>();
    for (const { employeeId, date } of touchedBy(this.loaded().assignments, change)) {
      const sectorId = this.catalog.employeeById().get(employeeId)?.sectorId ?? '';
      const ref = this.weekRef(sectorId, weekStartOf(date));
      refs.set(weekKey(ref), ref);
    }
    return [...refs.values()];
  }

  private async saveQueue(): Promise<void> {
    this.saving.set(true);
    this.saveFailed.set(false);
    try {
      for (let change = this.queue()[0]; change; change = this.queue()[0]) {
        const saved = change;
        const { weeks } = await firstValueFrom(
          this.api.changeSchedule({ ...saved, weeks: this.weeksOf(saved) }).pipe(retryTransient()),
        );
        this.savedWhileLoading.push(saved);
        this.weeksWhileLoading.push(...weeks);
        this.loaded.update((data) => ({
          weeks: newestWeeks([...data.weeks, ...weeks]),
          assignments: applyChange(data.assignments, saved),
        }));
        this.queue.update((queue) => queue.slice(1));
      }
    } catch (error) {
      if (isTransient(error)) {
        this.saveFailed.set(true);
      } else {
        // O servidor recusou: o que está na tela não vale mais.
        this.toasts.show(errorText(this.i18n, error), 'block');
        this.queue.set([]);
        this.forgetEdits();
        this.reload();
      }
    } finally {
      this.saving.set(false);
    }
  }

  private forgetEdits(): void {
    this.undoStack.set([]);
    this.redoStack.set([]);
  }

  async transition(to: 'published' | 'closed'): Promise<void> {
    const { from: weekStart } = this.range();
    const sectorIds = this.sectorsIn(to === 'published' ? 'draft' : 'published');
    // Uma edição ainda na fila mudaria a versão da semana no meio da publicação.
    await this.flush();
    if (this.pendingSaves()) return;
    const body = { weeks: sectorIds.map((id) => this.weekRef(id, weekStart)) };
    const request = to === 'published' ? this.api.publish(body) : this.api.close(body);
    request.subscribe({
      next: ({ weeks }) => {
        this.loaded.update((data) => ({
          ...data,
          weeks: newestWeeks([...data.weeks, ...weeks]),
        }));
        // Desfazer não pode atravessar uma publicação.
        this.forgetEdits();
        this.toasts.show(this.i18n.t(to === 'published' ? 'board.published' : 'board.closed'));
      },
      // O interceptor já avisou o motivo.
      error: (error: unknown) => {
        if (errorCode(error) === 'version_conflict') this.reload();
      },
    });
  }
}

function isUnavailable(employee: Employee, date: IsoDate): boolean {
  return (
    employee.fixedDaysOff.includes(weekdayOf(date)) ||
    employee.unavailabilities.some(({ from, to }) => date >= from && date <= to)
  );
}
