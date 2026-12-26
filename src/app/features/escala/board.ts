import { LiveAnnouncer } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragMove, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { CdkConnectedOverlay, type ConnectedPosition } from '@angular/cdk/overlay';
import { CdkScrollable } from '@angular/cdk/scrolling';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { filter, firstValueFrom, map, of, startWith, switchMap, timer } from 'rxjs';
import { CatalogStore } from '../../core/catalog.store';
import { Clock } from '../../core/clock';
import { I18n } from '../../core/i18n/i18n';
import type { Id, IsoDate, Violation } from '../../domain/models';
import type { ChangeCheck } from '../../domain/rules/engine';
import { addDays, monthRange } from '../../domain/time';
import { Dialogs } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';
import { Magnet } from '../../shared/ui/magnet';
import { ViolationText } from '../../shared/violation-text';
import { BoardCell } from './board-cell';
import { type BoardQuery, BoardStore, type CellItem, type Held, cellKey } from './board.store';
import { CellEditor } from './cell-editor';
import { CoverageCell } from './coverage-cell';
import { DragPreview } from './drag-preview';
import { IssuesPanel } from './issues-panel';
import { PatternDialog, type PatternChoice, type PatternDialogData } from './pattern-dialog';
import { ShortcutsDialog } from './shortcuts-dialog';

/** Nomes dos parâmetros na URL. */
const PARAMS = {
  unitId: 'unidade',
  sectorId: 'setor',
  role: 'cargo',
  skillId: 'habilidade',
  view: 'visao',
  date: 'data',
} as const satisfies Record<keyof BoardQuery, string>;

/** Quanto o ímã fica parado sobre uma célula antes de consultar o servidor. */
const SERVER_CHECK_MS = 150;

const EDITOR_POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  { originX: 'end', originY: 'center', overlayX: 'start', overlayY: 'center', offsetX: 4 },
  { originX: 'start', originY: 'center', overlayX: 'end', overlayY: 'center', offsetX: -4 },
];

@Component({
  selector: 'tn-board',
  imports: [
    BoardCell,
    CdkConnectedOverlay,
    CdkDrag,
    CdkDragPreview,
    CdkDropList,
    CdkScrollable,
    CellEditor,
    CoverageCell,
    DragPreview,
    Icon,
    IssuesPanel,
    LoadState,
    Magnet,
    RouterLink,
  ],
  providers: [BoardStore],
  templateUrl: './board.html',
  styleUrl: './board.scss',
  host: {
    '(document:keydown)': 'onGlobalKey($event)',
    '(document:keyup.control)': 'setCopy(false)',
    '(window:beforeunload)': 'warnUnsaved($event)',
  },
})
export class Board {
  protected readonly store = inject(BoardStore);
  protected readonly catalog = inject(CatalogStore);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  private readonly text = inject(ViolationText);
  private readonly clock = inject(Clock);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialogs = inject(Dialogs);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');

  protected readonly editorPositions = EDITOR_POSITIONS;

  // Filtros na URL -----------------------------------------------------------------------------

  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly query = computed<BoardQuery>(() => {
    const params = this.params();
    const read = (key: keyof BoardQuery) => params.get(PARAMS[key]) ?? '';
    const units = this.catalog.ownUnits();
    const unitId = units.find((u) => u.id === read('unitId'))?.id ?? units[0]?.id ?? '';
    const sectors = this.catalog.ownSectors().filter((s) => s.unitId === unitId);
    const date = read('date');
    return {
      unitId,
      sectorId: sectors.some((s) => s.id === read('sectorId')) ? read('sectorId') : '',
      role: read('role'),
      skillId: read('skillId'),
      view: read('view') === 'mes' ? 'month' : 'week',
      date:
        /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(Date.parse(date)) ? date : this.clock.today(),
    };
  });

  protected readonly unitSectors = computed(() =>
    this.catalog.ownSectors().filter((s) => s.unitId === this.query().unitId),
  );

  protected patch(change: Partial<BoardQuery>): void {
    const next = { ...this.query(), ...change };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        [PARAMS.unitId]: this.catalog.ownUnits().length > 1 ? next.unitId : null,
        [PARAMS.sectorId]: next.sectorId || null,
        [PARAMS.role]: next.role || null,
        [PARAMS.skillId]: next.skillId || null,
        [PARAMS.view]: next.view === 'month' ? 'mes' : null,
        [PARAMS.date]: next.date,
      },
    });
  }

  protected step(direction: 1 | -1): void {
    const { view, date } = this.query();
    if (view === 'week') return this.patch({ date: addDays(date, 7 * direction) });
    const { from, to } = monthRange(date);
    this.patch({ date: direction > 0 ? addDays(to, 1) : monthRange(addDays(from, -1)).from });
  }

  protected goToday(): void {
    this.patch({ date: this.clock.today() });
  }

  protected readonly heading = computed(() => {
    const { from, to } = this.store.range();
    return this.query().view === 'month'
      ? this.i18n.date(from, 'month')
      : `${this.i18n.date(from, 'dayMonth')} – ${this.i18n.date(to, 'medium')}`;
  });

  constructor() {
    effect(() => this.store.query.set(this.query()));
    effect(() => {
      // Trocar o recorte desfaz a seleção: ela apontaria para células que sumiram.
      this.query();
      untracked(() => {
        this.selection.set(new Set());
        this.people.set(new Set());
        this.editing.set(null);
        this.active.update(({ row, col }) => ({ row, col: Math.min(col, 6) }));
      });
    });
  }

  // Ímã na mão ---------------------------------------------------------------------------------

  protected readonly postId = signal<Id>('');
  protected readonly held = signal<Held | null>(null);
  protected readonly dragging = signal(false);
  protected readonly target = signal<string | null>(null);
  protected readonly placedId = signal<string | null>(null);

  /** O parecer das regras para cada célula, calculado uma vez quando o ímã sai do lugar. */
  protected readonly checks = computed<ReadonlyMap<string, ChangeCheck | null> | null>(() => {
    const held = this.held();
    if (!held) return null;
    return new Map(
      this.store
        .rows()
        .flatMap((row) =>
          row.cells.map((c) => [c.key, this.store.check(held, c.employeeId, c.date)] as const),
        ),
    );
  });

  /** O parecer do servidor para a célula sob o ímã, quando ele chega. */
  private readonly serverCheck = toSignal(
    toObservable(computed(() => ({ held: this.held(), key: this.target() }))).pipe(
      switchMap(({ held, key }) => {
        const [employeeId = '', date = ''] = key?.split('|') ?? [];
        if (!held || !key) return of(null);
        // Só pergunta quando a peça para: passar por cima de uma célula não vale uma consulta.
        return timer(SERVER_CHECK_MS).pipe(
          switchMap(() => this.store.validate(held, employeeId, date)),
          map((check) => check && { held, key, check }),
          startWith(null),
        );
      }),
    ),
    { initialValue: null },
  );

  /** O servidor tem a palavra final: um bloqueio dele vale mesmo se o motor daqui liberou. */
  private checkAt(held: Held, key: string): ChangeCheck | null {
    const [employeeId = '', date = ''] = key.split('|');
    const local = this.store.check(held, employeeId, date);
    const server = this.serverCheck();
    return local && server?.held === held && server.key === key ? server.check : local;
  }

  private readonly targetCheck = computed(() => {
    const [held, key] = [this.held(), this.target()];
    return held && key ? this.checkAt(held, key) : undefined;
  });
  protected readonly verdict = computed(() => {
    const check = this.targetCheck();
    if (check === undefined) return null;
    if (!check?.allowed) return 'block';
    return check.violations.length ? 'warn' : 'ok';
  });
  protected readonly hint = computed(() => this.explain(this.targetCheck()));
  protected readonly heldShift = computed(() =>
    this.catalog.shiftById().get(this.held()?.shiftId ?? ''),
  );

  private explain(check: ChangeCheck | null | undefined): string {
    if (check === undefined) return '';
    if (check === null) return this.t('api.week_closed');
    if (!check.violations.length) return this.t('board.canDrop');
    const blocks = check.violations.filter((v) => v.severity === 'block');
    return (blocks.length ? blocks : check.violations).map((v) => this.text.message(v)).join(' ');
  }

  protected grabNew(shiftId: Id): void {
    this.editing.set(null);
    this.held.set({ shiftId, postId: this.postId(), origin: null, copy: false });
    this.dragging.set(true);
  }

  protected grabPlaced({ assignment }: CellItem): void {
    this.editing.set(null);
    this.held.set({ ...assignment, origin: assignment, copy: false });
    this.dragging.set(true);
  }

  protected onDragMove(event: CdkDragMove): void {
    const { x, y } = event.pointerPosition;
    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-cell]');
    this.target.set(cell?.dataset['cell'] ?? null);
    this.setCopy(event.event.ctrlKey || event.event.altKey);
  }

  protected setCopy(copy: boolean): void {
    const held = this.held();
    if (held?.origin && held.copy !== copy && this.dragging()) this.held.set({ ...held, copy });
  }

  protected onDragEnd(): void {
    const key = this.target();
    if (key) this.dropOn(key);
    this.release();
    // O navegador ainda dispara um clique depois de soltar.
    setTimeout(() => this.dragging.set(false));
  }

  protected release(): void {
    this.held.set(null);
    this.target.set(null);
  }

  /** Pega um turno da calha para colocar com cliques ou pelo teclado. */
  protected pickNew(shiftId: Id): void {
    if (this.dragging()) return;
    if (this.held()?.shiftId === shiftId && !this.held()?.origin) return this.release();
    this.editing.set(null);
    this.held.set({ shiftId, postId: this.postId(), origin: null, copy: false });
    this.target.set(this.activeKey());
    this.focusActive();
    this.announcePick();
  }

  private pickPlaced(key: string): void {
    const item = this.cellAt(key)?.items[0];
    if (!item || this.cellAt(key)?.locked) return;
    this.held.set({ ...item.assignment, origin: item.assignment, copy: false });
    this.target.set(key);
    this.announcePick();
  }

  private announcePick(): void {
    this.say(this.t('announce.picked', { shift: this.heldShift()?.name ?? '' }));
  }

  private dropOn(key: string): boolean {
    const held = this.held();
    const [employeeId = '', date = ''] = key.split('|');
    if (!held) return false;
    const check = this.checkAt(held, key);
    const reason = this.explain(check);
    const placed = check?.allowed ? this.store.place(held, employeeId, date) : null;
    const where = { person: this.nameOf(employeeId), day: this.i18n.date(date, 'full') };
    if (!placed) {
      this.say(this.t('announce.refused', { ...where, reason }));
      return false;
    }
    this.markPlaced(placed.id);
    const shift = this.catalog.shiftById().get(held.shiftId)?.name ?? '';
    this.say(this.t('announce.placed', { ...where, shift }));
    return true;
  }

  private markPlaced(id: string): void {
    this.placedId.set(id);
    setTimeout(() => this.placedId.update((current) => (current === id ? null : current)), 400);
  }

  private say(message: string): void {
    void this.announcer.announce(message, 'assertive');
  }

  // Grade e teclado ----------------------------------------------------------------------------

  protected readonly active = signal({ row: 0, col: 0 });
  protected readonly selection = signal<ReadonlySet<string>>(new Set());
  protected readonly people = signal<ReadonlySet<Id>>(new Set());
  protected readonly editing = signal<string | null>(null);
  protected readonly editorOrigin = signal<ElementRef<HTMLElement> | null>(null);
  protected readonly issuesOpen = signal(false);
  private anchor = { row: 0, col: 0 };

  protected readonly activeKey = computed(() => {
    const rows = this.store.rows();
    const { row, col } = this.active();
    return rows[Math.min(row, rows.length - 1)]?.cells[col]?.key ?? null;
  });
  protected readonly editingCell = computed(() => {
    const key = this.editing();
    return key ? (this.cellAt(key) ?? null) : null;
  });
  protected readonly allPeople = computed(
    () => this.people().size > 0 && this.people().size === this.store.rows().length,
  );
  /** Ações em lote valem para as pessoas marcadas ou, sem marcação, para todas as visíveis. */
  protected readonly targetPeople = computed(() =>
    this.people().size ? [...this.people()] : this.store.employees().map((e) => e.id),
  );

  private cellAt(key: string) {
    const [employeeId] = key.split('|');
    return this.store
      .rows()
      .find((r) => r.employee.id === employeeId)
      ?.cells.find((c) => c.key === key);
  }

  private nameOf(employeeId: Id): string {
    return this.catalog.employeeById().get(employeeId)?.name ?? '';
  }

  private position(key: string): { row: number; col: number } | null {
    const [employeeId, date] = key.split('|');
    const row = this.store.rows().findIndex((r) => r.employee.id === employeeId);
    const col = this.store.days().findIndex((d) => d.date === date);
    return row < 0 || col < 0 ? null : { row, col };
  }

  private element(key: string | null): HTMLElement | null {
    return key
      ? (this.grid()?.nativeElement.querySelector<HTMLElement>(
          `[data-cell="${CSS.escape(key)}"]`,
        ) ?? null)
      : null;
  }

  private focusActive(): void {
    // Espera o tabindex novo chegar ao DOM.
    setTimeout(() => this.element(this.activeKey())?.focus());
  }

  protected onGridClick(event: MouseEvent): void {
    const key = (event.target as HTMLElement).closest<HTMLElement>('[data-cell]')?.dataset['cell'];
    const at = key ? this.position(key) : null;
    if (!key || !at || this.dragging()) return;
    this.active.set(at);
    if (this.held()) {
      this.target.set(key);
      if (this.dropOn(key) && this.held()?.origin) this.release();
      return;
    }
    if (event.shiftKey) return this.selectTo(at);
    this.anchor = at;
    if (event.ctrlKey || event.metaKey) return this.toggleSelected(key);
    this.selection.set(new Set());
    this.openEditor(key);
  }

  protected onGridKey(event: KeyboardEvent): void {
    const key = this.activeKey();
    if (!key || !(event.target as HTMLElement).matches('[data-cell]')) return;
    if (this.onMoveKey(event)) return;
    const held = this.held();
    switch (event.key) {
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (held) {
          if (this.dropOn(key) && held.origin) this.release();
        } else if (event.key === 'Enter') {
          this.openEditor(key);
        } else if (event.ctrlKey) {
          this.toggleSelected(key);
        } else if (this.cellAt(key)?.items.length) {
          this.pickPlaced(key);
        }
        break;
      case 'c':
      case 'C':
        if (held?.origin && !event.ctrlKey) {
          this.held.set({ ...held, copy: !held.copy });
          this.say(this.t(held.copy ? 'announce.moving' : 'announce.copying'));
        }
        break;
      case 'Delete':
      case 'Backspace':
        event.preventDefault();
        this.removeSelected(this.selection().size ? this.selection() : [key]);
        break;
    }
  }

  private onMoveKey(event: KeyboardEvent): boolean {
    const rows = this.store.rows().length;
    const cols = this.store.days().length;
    let { row, col } = this.active();
    switch (event.key) {
      case 'ArrowUp':
        row--;
        break;
      case 'ArrowDown':
        row++;
        break;
      case 'ArrowLeft':
        col--;
        break;
      case 'ArrowRight':
        col++;
        break;
      case 'Home':
        col = 0;
        if (event.ctrlKey) row = 0;
        break;
      case 'End':
        col = cols - 1;
        if (event.ctrlKey) row = rows - 1;
        break;
      case 'PageUp':
        row -= 5;
        break;
      case 'PageDown':
        row += 5;
        break;
      default:
        return false;
    }
    event.preventDefault();
    const at = {
      row: Math.max(0, Math.min(rows - 1, row)),
      col: Math.max(0, Math.min(cols - 1, col)),
    };
    this.active.set(at);
    this.focusActive();
    if (this.held()) {
      this.target.set(this.activeKey());
      this.say(this.hint());
    } else if (event.shiftKey) {
      this.selectTo(at);
    } else {
      this.anchor = at;
    }
    return true;
  }

  protected onGlobalKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.held() && !this.dragging()) {
        this.release();
        this.say(this.t('announce.cancelled'));
      } else if (!this.editing()) {
        this.selection.set(new Set());
      }
      return;
    }
    if (event.key === 'Control') return this.setCopy(true);
    const typing = (event.target as HTMLElement).closest('input, select, textarea, [role=dialog]');
    if (!(event.ctrlKey || event.metaKey) || typing) return;
    const letter = event.key.toLowerCase();
    if (letter === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.undo();
    } else if (letter === 'y' || (letter === 'z' && event.shiftKey)) {
      event.preventDefault();
      this.redo();
    }
  }

  protected undo(): void {
    if (this.store.undo()) this.say(this.t('announce.undone'));
  }

  protected redo(): void {
    if (this.store.redo()) this.say(this.t('announce.redone'));
  }

  // Seleção e lote -----------------------------------------------------------------------------

  private toggleSelected(key: string): void {
    this.selection.update((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  private selectTo(at: { row: number; col: number }): void {
    const [top, bottom] = [this.anchor.row, at.row].sort((a, b) => a - b) as [number, number];
    const [left, right] = [this.anchor.col, at.col].sort((a, b) => a - b) as [number, number];
    this.selection.set(
      new Set(
        this.store
          .rows()
          .slice(top, bottom + 1)
          .flatMap((r) => r.cells.slice(left, right + 1).map((c) => c.key)),
      ),
    );
  }

  protected togglePerson(id: Id): void {
    this.people.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected toggleEveryone(): void {
    this.people.set(
      this.allPeople() ? new Set() : new Set(this.store.employees().map((e) => e.id)),
    );
  }

  protected removeSelected(keys: Iterable<string>): void {
    const removed = this.store.removeCells(keys);
    if (removed) this.say(this.i18n.plural('announce.removed', removed));
    this.selection.set(new Set());
  }

  protected fillSelected(shiftId: Id): void {
    this.store.fillSelection(shiftId, this.postId(), this.selection());
    this.selection.set(new Set());
  }

  protected async copyWeek(): Promise<void> {
    const people = this.targetPeople();
    const replaced = this.store.nextWeekCount(people);
    if (replaced) {
      const ok = await firstValueFrom(
        this.dialogs.confirm({
          title: this.t('board.copyTitle'),
          message: this.i18n.plural('board.copyReplaces', replaced),
          confirm: this.t('board.copyConfirm'),
        }),
      );
      if (!ok) return;
    }
    this.store.copyWeek(people);
    this.step(1);
  }

  protected openPattern(): void {
    const people = this.targetPeople();
    const { from: min, to: max } = this.store.loadedRange();
    this.dialogs
      .open<PatternChoice, PatternDialogData>(PatternDialog, {
        people: people.length,
        ...this.store.range(),
        min,
        max,
      })
      .pipe(filter((choice) => choice !== undefined))
      .subscribe((choice) => this.store.applyPattern({ employeeIds: people, ...choice }));
  }

  // Editor da célula ---------------------------------------------------------------------------

  private openEditor(key: string): void {
    const element = this.element(key);
    if (!element || this.cellAt(key)?.locked) return;
    this.editorOrigin.set(new ElementRef(element));
    this.editing.set(key);
  }

  protected closeEditor(): void {
    if (!this.editing()) return;
    this.editing.set(null);
    this.focusActive();
  }

  protected chooseInEditor(held: Held): void {
    const key = this.editing();
    this.held.set(held);
    if (key) this.dropOn(key);
    this.release();
    this.closeEditor();
  }

  protected removeInEditor(): void {
    const key = this.editing();
    if (key) this.removeSelected([key]);
    this.closeEditor();
  }

  // Pendências e publicação --------------------------------------------------------------------

  protected goToIssue(issue: Violation): void {
    this.reveal(cellKey(issue.employeeId, issue.date));
  }

  protected goToDay(date: IsoDate): void {
    const first = this.store.rows()[0];
    if (first) this.reveal(cellKey(first.employee.id, date));
  }

  private reveal(key: string): void {
    const at = this.position(key);
    if (!at) return;
    this.active.set(at);
    this.anchor = at;
    this.element(key)?.scrollIntoView({ block: 'center', inline: 'center' });
    this.focusActive();
  }

  protected async publish(): Promise<void> {
    const sectorIds = this.store.sectorsIn('draft');
    const blocks = this.store.blocksIn(sectorIds).length;
    if (blocks) {
      this.issuesOpen.set(true);
      await firstValueFrom(
        this.dialogs.confirm({
          title: this.t('publish.blockedTitle'),
          message: this.i18n.plural('publish.blocked', blocks),
          confirm: this.t('publish.review'),
        }),
      );
      return;
    }
    const missing = this.store
      .days()
      .flatMap((d) => d.coverage)
      .reduce((total, c) => total + c.missing, 0);
    const ok = await firstValueFrom(
      this.dialogs.confirm({
        title: this.t('publish.title'),
        message: [
          this.t('publish.message'),
          ...(missing ? [this.i18n.plural('publish.missing', missing)] : []),
        ].join(' '),
        confirm: this.t('publish.confirm'),
      }),
    );
    if (!ok) return;
    // O servidor precisa ter todas as edições antes de conferir.
    await this.store.flush();
    if (!this.store.pendingSaves()) this.store.transition('published');
  }

  protected async close(): Promise<void> {
    const ok = await firstValueFrom(
      this.dialogs.confirm({
        title: this.t('close.title'),
        message: this.t('close.message'),
        confirm: this.t('close.confirm'),
      }),
    );
    if (!ok) return;
    await this.store.flush();
    if (!this.store.pendingSaves()) this.store.transition('closed');
  }

  protected openShortcuts(): void {
    this.dialogs.open(ShortcutsDialog);
  }

  // Saída --------------------------------------------------------------------------------------

  protected warnUnsaved(event: Event): void {
    if (this.store.pendingSaves()) event.preventDefault();
  }

  async canLeave(): Promise<boolean> {
    if (!this.store.pendingSaves()) return true;
    await this.store.flush();
    if (!this.store.pendingSaves()) return true;
    return firstValueFrom(
      this.dialogs.confirm({
        title: this.t('leave.title'),
        message: this.i18n.plural('leave.message', this.store.pendingSaves()),
        confirm: this.t('leave.confirm'),
        danger: true,
      }),
    );
  }
}
