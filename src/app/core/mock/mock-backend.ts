import type { ChangeSet } from '../../domain/changes';
import { applyChange, touchedBy } from '../../domain/changes';
import type {
  Assignment,
  AuditAction,
  AuditEntry,
  Id,
  IsoDate,
  Role,
  RuleSetting,
  ScheduleStatus,
  SessionUser,
  SwapRequest,
  WeekSchedule,
} from '../../domain/models';
import { createContext } from '../../domain/rules/context';
import {
  type ChangeCheck,
  applySwap,
  checkChange,
  checkSwap,
  evaluateEmployee,
  groupByEmployee,
} from '../../domain/rules/engine';
import { SWAP_FROM, SWAP_RESULT, type SwapAction, isOpen, swapActions } from '../../domain/swaps';
import { addDays, wallClock, weekStartOf } from '../../domain/time';
import type {
  ApiErrorCode,
  Catalog,
  ChangeResult,
  CollectionName,
  DemoAccount,
  LoginResponse,
  NewSwap,
  ScheduleChange,
  WeekRef,
  WeekTransition,
  WeeksResult,
} from '../api/contracts';
import { DEMO_PASSWORD } from './demo';
import { type Database, createSeed, defaultRules } from './seed';

export interface MockRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
  token: string | null;
}

export interface MockResponse {
  status: number;
  body: unknown;
}

export interface DatabaseStore {
  load(): Database | null;
  save(database: Database): void;
}

class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
  ) {
    super(code);
  }
}

interface Call {
  db: Database;
  user: SessionUser;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
}

interface Route {
  method: string;
  path: string;
  roles: readonly Role[] | 'public';
  handle: (call: Call) => unknown;
}

const ANYONE: readonly Role[] = ['admin', 'manager', 'employee'];
const STAFF: readonly Role[] = ['admin', 'manager'];
const ADMIN: readonly Role[] = ['admin'];
const COLLECTIONS: CollectionName[] = [
  'units',
  'sectors',
  'posts',
  'skills',
  'employees',
  'shifts',
  'needs',
];
const MAX_AUDIT = 2000;

/**
 * Servidor de mentira, sem Angular e sem rede. Confere perfil, situação da semana e regras
 * como um servidor real faria: a interface nunca é a única barreira.
 */
export class MockBackend {
  constructor(
    private readonly store: DatabaseStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  readonly routes: readonly Route[] = [
    {
      method: 'GET',
      path: '/auth/accounts',
      roles: 'public',
      handle: ({ db }) => this.accounts(db),
    },
    { method: 'POST', path: '/auth/login', roles: 'public', handle: (c) => this.login(c) },
    { method: 'POST', path: '/auth/refresh', roles: 'public', handle: (c) => this.refresh(c) },
    { method: 'POST', path: '/auth/logout', roles: 'public', handle: () => null },
    { method: 'GET', path: '/auth/me', roles: ANYONE, handle: ({ user }) => user },
    { method: 'POST', path: '/demo/reset', roles: 'public', handle: () => this.reset() },

    { method: 'GET', path: '/catalog', roles: ANYONE, handle: (c) => this.catalog(c) },
    ...COLLECTIONS.flatMap((name): Route[] => [
      { method: 'GET', path: `/${name}`, roles: STAFF, handle: (c) => this.list(c, name) },
      { method: 'GET', path: `/${name}/:id`, roles: STAFF, handle: (c) => this.read(c, name) },
      { method: 'POST', path: `/${name}`, roles: ADMIN, handle: (c) => this.create(c, name) },
      { method: 'PUT', path: `/${name}/:id`, roles: ADMIN, handle: (c) => this.update(c, name) },
      { method: 'DELETE', path: `/${name}/:id`, roles: ADMIN, handle: (c) => this.remove(c, name) },
    ]),
    { method: 'PUT', path: '/units/:id/rules', roles: ADMIN, handle: (c) => this.saveRules(c) },

    { method: 'GET', path: '/schedule', roles: ANYONE, handle: (c) => this.schedule(c) },
    { method: 'POST', path: '/schedule/changes', roles: STAFF, handle: (c) => this.change(c) },
    { method: 'POST', path: '/schedule/validate', roles: STAFF, handle: (c) => this.validate(c) },
    {
      method: 'POST',
      path: '/schedule/publish',
      roles: STAFF,
      handle: (c) => this.transition(c, 'draft', 'published'),
    },
    {
      method: 'POST',
      path: '/schedule/close',
      roles: STAFF,
      handle: (c) => this.transition(c, 'published', 'closed'),
    },

    { method: 'GET', path: '/swaps', roles: ANYONE, handle: (c) => this.swaps(c) },
    { method: 'POST', path: '/swaps', roles: ['employee'], handle: (c) => this.requestSwap(c) },
    { method: 'POST', path: '/swaps/:id/:action', roles: ANYONE, handle: (c) => this.actOnSwap(c) },
    { method: 'GET', path: '/audit', roles: STAFF, handle: (c) => this.audit(c) },
  ];

  handle(request: MockRequest): MockResponse {
    try {
      for (const route of this.routes) {
        const params = route.method === request.method ? match(route.path, request.path) : null;
        if (!params) continue;
        const db = this.store.load() ?? this.seed();
        const user = this.userOf(db, request.token);
        if (route.roles !== 'public') {
          if (!user) throw new ApiFailure(401, 'unauthorized');
          if (!route.roles.includes(user.role)) throw new ApiFailure(403, 'forbidden');
        }
        const result = route.handle({
          db,
          user: user as SessionUser,
          params,
          query: request.query,
          body: request.body,
        });
        if (request.method !== 'GET' && route.path !== '/demo/reset') this.store.save(db);
        // Cópia: quem recebe a resposta não pode alterar o "banco" por referência.
        return { status: 200, body: structuredClone(result ?? null) };
      }
      throw new ApiFailure(404, 'not_found');
    } catch (error) {
      if (error instanceof ApiFailure) return { status: error.status, body: { code: error.code } };
      throw error;
    }
  }

  private seed(): Database {
    const now = this.now();
    const db = createSeed(wallClock(now).date, now.toISOString());
    this.store.save(db);
    return db;
  }

  private reset(): null {
    this.seed();
    return null;
  }

  // Sessão -------------------------------------------------------------------------------------

  private accounts(db: Database): DemoAccount[] {
    const operation = db.sectors.find((s) => s.id === 'norte-operacao') ?? db.sectors[0];
    const sectorName = operation?.name ?? null;
    return [
      {
        id: 'admin',
        email: 'admin@turno.example',
        name: 'Otávio Lemos',
        role: 'admin',
        sectorName: null,
      },
      {
        id: 'manager',
        email: 'gestora.norte@turno.example',
        name: 'Marina Teixeira',
        role: 'manager',
        sectorName,
      },
      ...db.employees
        .filter((e) => e.sectorId === operation?.id)
        .map((e) => ({
          id: e.id,
          email: `${normalize(e.name).replaceAll(' ', '.')}@turno.example`,
          name: e.name,
          role: 'employee' as const,
          sectorName,
        })),
    ];
  }

  private userOf(db: Database, token: string | null): SessionUser | null {
    const id = token?.startsWith('demo.') ? token.slice(5) : null;
    const account = this.accounts(db).find((a) => a.id === id);
    if (!account) return null;
    const employee = db.employees.find((e) => e.id === account.id);
    const sectorId = employee?.sectorId ?? (account.role === 'manager' ? 'norte-operacao' : null);
    return {
      id: account.id,
      name: account.name,
      role: account.role,
      sectorId,
      sectorIds: sectorId ? [sectorId] : [],
      employeeId: employee?.id ?? null,
    };
  }

  private login({ db, body }: Call): LoginResponse {
    const { email = '', password } = (body ?? {}) as { email?: string; password?: string };
    const account = this.accounts(db).find((a) => a.email === email.trim().toLowerCase());
    if (!account || password !== DEMO_PASSWORD) throw new ApiFailure(401, 'bad_credentials');
    return this.open(db, `demo.${account.id}`);
  }

  /** O token do simulador não vence: renovar devolve o mesmo. */
  private refresh({ db, body }: Call): LoginResponse {
    return this.open(db, (body as { refreshToken?: string } | null)?.refreshToken ?? '');
  }

  private open(db: Database, token: string): LoginResponse {
    const user = this.userOf(db, token);
    if (!user) throw new ApiFailure(401, 'unauthorized');
    return { token, refreshToken: token, expiresIn: 900, user };
  }

  /** O administrador alcança todos os setores; os outros, só os seus. */
  private reaches(user: SessionUser, sectorId: Id | undefined): boolean {
    return user.role === 'admin' || (!!sectorId && user.sectorIds.includes(sectorId));
  }

  // Cadastros ----------------------------------------------------------------------------------

  private catalog({ db, user }: Call): Catalog {
    const { units, sectors, posts, skills, shifts, needs, rules } = db;
    if (user.role !== 'employee') {
      return {
        units,
        sectors,
        posts,
        skills,
        shifts,
        rules,
        needs: needs.filter((n) => this.reaches(user, sectorOfPost(db, n.postId))),
        employees: db.employees.filter((e) => this.reaches(user, e.sectorId)),
      };
    }
    // Colegas veem só nome e cargo: bloqueios e folgas fixas são de cada um.
    const employees = db.employees
      .filter((e) => this.reaches(user, e.sectorId))
      .map((e) =>
        e.id === user.employeeId
          ? e
          : { ...e, skillIds: [], fixedDaysOff: [], unavailabilities: [], weeklyHours: 0 },
      );
    return { units, sectors, posts, skills, shifts, needs: [], rules: [], employees };
  }

  /** Os cadastros que a pessoa alcança. O gestor não vê gente nem cobertura de outros setores. */
  private visible({ db, user }: Call, name: CollectionName) {
    if (name === 'employees') return db.employees.filter((e) => this.reaches(user, e.sectorId));
    if (name === 'needs') {
      return db.needs.filter((n) => this.reaches(user, sectorOfPost(db, n.postId)));
    }
    return db[name];
  }

  private list(call: Call, name: CollectionName) {
    const { q = '', page = '0', size = '100', sort, ...filters } = call.query;
    const [field = '', direction] = sort?.split(',') ?? [];
    const term = normalize(q);
    const items = (this.visible(call, name) as unknown as Record<string, unknown>[]).filter(
      (item) =>
        normalize(`${item['name'] ?? ''} ${item['role'] ?? ''}`).includes(term) &&
        Object.entries(filters).every(([key, value]) => !value || item[key] === value),
    );
    if (field) {
      const sign = direction === 'desc' ? -1 : 1;
      const text = (item: Record<string, unknown>) => String(item[field] ?? '');
      items.sort((a, b) => sign * text(a).localeCompare(text(b), 'pt-BR', { numeric: true }));
    }
    return items.slice(Number(page) * Number(size), (Number(page) + 1) * Number(size));
  }

  private read(call: Call, name: CollectionName) {
    const list = this.visible(call, name) as { id: Id }[];
    const item = list.find((i) => i.id === call.params['id']);
    if (!item) throw new ApiFailure(404, 'not_found');
    return item;
  }

  private create(call: Call, name: CollectionName) {
    const item = this.validItem(call);
    const created = { ...item, id: crypto.randomUUID() };
    (call.db[name] as { id: Id }[]).push(created);
    if (name === 'units') call.db.rules.push(...defaultRules(created.id));
    this.log(call, 'catalog.created', { subject: labelOf(call.db, item) });
    return created;
  }

  private update(call: Call, name: CollectionName) {
    const list = call.db[name] as { id: Id }[];
    const index = list.findIndex((i) => i.id === call.params['id']);
    if (index < 0) throw new ApiFailure(404, 'not_found');
    const item = { ...this.validItem(call), id: call.params['id'] as Id };
    list[index] = item;
    this.log(call, 'catalog.updated', { subject: labelOf(call.db, item) });
    return item;
  }

  private remove(call: Call, name: CollectionName) {
    const { db, params } = call;
    const id = params['id'] as Id;
    const list = db[name] as { id: Id }[];
    const item = list.find((i) => i.id === id);
    if (!item) throw new ApiFailure(404, 'not_found');
    if (isReferenced(db, name, id)) throw new ApiFailure(409, 'in_use');
    list.splice(list.indexOf(item), 1);
    if (name === 'units') db.rules = db.rules.filter((r) => r.unitId !== id);
    this.log(call, 'catalog.deleted', { subject: labelOf(db, item) });
  }

  private validItem({ body }: Call): Record<string, unknown> {
    const item = body as Record<string, unknown> | null;
    if (!item || ('name' in item && !String(item['name']).trim())) {
      throw new ApiFailure(422, 'invalid');
    }
    return item;
  }

  private saveRules(call: Call) {
    const { db, params, body } = call;
    const unit = db.units.find((u) => u.id === params['id']);
    if (!unit) throw new ApiFailure(404, 'not_found');
    const rules = (body as RuleSetting[]).map((r) => ({ ...r, unitId: unit.id }));
    db.rules = [...db.rules.filter((r) => r.unitId !== unit.id), ...rules];
    this.log(call, 'rules.updated', { subject: unit.name });
    return rules;
  }

  // Escala -------------------------------------------------------------------------------------

  private statusOf(db: Database, sectorId: Id | undefined, date: IsoDate): ScheduleStatus {
    const weekStart = weekStartOf(date);
    return (
      db.weeks.find((w) => w.sectorId === sectorId && w.weekStart === weekStart)?.status ?? 'draft'
    );
  }

  private sectorOf(db: Database, employeeId: Id): Id | undefined {
    return db.employees.find((e) => e.id === employeeId)?.sectorId;
  }

  private schedule({ db, user, query }: Call) {
    const { unitId, from = '', to = '' } = query as { unitId?: string; from?: string; to?: string };
    const sectorIds = new Set(
      db.sectors
        .filter((s) => (!unitId || s.unitId === unitId) && this.reaches(user, s.id))
        .map((s) => s.id),
    );
    const sectorByEmployee = new Map(db.employees.map((e) => [e.id, e.sectorId]));
    return {
      assignments: db.assignments.filter((a) => {
        const sectorId = sectorByEmployee.get(a.employeeId);
        return (
          a.date >= from &&
          a.date <= to &&
          !!sectorId &&
          sectorIds.has(sectorId) &&
          (user.role !== 'employee' || this.statusOf(db, sectorId, a.date) !== 'draft')
        );
      }),
      weeks: db.weeks.filter(
        (w) => sectorIds.has(w.sectorId) && w.weekStart >= weekStartOf(from) && w.weekStart <= to,
      ),
    };
  }

  /** Confere o alcance e devolve os turnos tocados, como estavam e como ficam. */
  private touched({ db, user }: Call, change: ChangeSet): Assignment[] {
    const touched = touchedBy(db.assignments, change);
    for (const { employeeId } of touched) {
      const sectorId = this.sectorOf(db, employeeId);
      if (!sectorId) throw new ApiFailure(422, 'invalid');
      if (!this.reaches(user, sectorId)) throw new ApiFailure(403, 'forbidden');
    }
    return touched;
  }

  private validate(call: Call): ChangeCheck {
    const { db } = call;
    const change = call.body as ChangeSet;
    const people = this.touched(call, change).map((a) => a.employeeId);
    return checkChange(
      createContext(db),
      db.assignments,
      applyChange(db.assignments, change),
      people,
    );
  }

  private weekOf(db: Database, sectorId: Id, weekStart: IsoDate): WeekSchedule | undefined {
    return db.weeks.find((w) => w.sectorId === sectorId && w.weekStart === weekStart);
  }

  /** Quem grava precisa ter visto a versão atual: outra aba pode ter mudado a semana. */
  private assertCurrent(db: Database, seen: readonly WeekRef[], sectorId: Id, start: IsoDate) {
    const ref = seen.find((w) => w.sectorId === sectorId && w.weekStart === start);
    if (!ref) throw new ApiFailure(422, 'invalid');
    if (ref.version !== (this.weekOf(db, sectorId, start)?.version ?? null)) {
      throw new ApiFailure(409, 'version_conflict');
    }
  }

  private advance(db: Database, sectorId: Id, weekStart: IsoDate, to?: ScheduleStatus) {
    const old = this.weekOf(db, sectorId, weekStart);
    const week: WeekSchedule = {
      sectorId,
      weekStart,
      status: to ?? old?.status ?? 'draft',
      version: old ? old.version + 1 : 0,
    };
    db.weeks = [...db.weeks.filter((w) => w !== old), week];
    return week;
  }

  private change(call: Call): ChangeResult {
    const { db } = call;
    const change = call.body as ScheduleChange;
    const touched = this.touched(call, change);
    const previous = touched.slice(0, touched.length - change.upserts.length);
    const weeks = new Map(
      touched.map((a) => {
        const sectorId = this.sectorOf(db, a.employeeId) as Id;
        const weekStart = weekStartOf(a.date);
        return [`${sectorId}|${weekStart}`, { sectorId, weekStart }];
      }),
    );
    const saved = new Map(previous.map((a) => [a.id, JSON.stringify(a)]));
    // A resposta anterior se perdeu e a mesma gravação voltou: já está feita.
    const repeated =
      !change.removals.some((id) => saved.has(id)) &&
      change.upserts.every((a) => saved.get(a.id) === JSON.stringify(a));
    if (repeated) {
      const current = [...weeks.values()].flatMap(
        (w) => this.weekOf(db, w.sectorId, w.weekStart) ?? [],
      );
      return { weeks: current, violations: [] };
    }
    for (const w of weeks.values()) {
      this.assertCurrent(db, change.weeks ?? [], w.sectorId, w.weekStart);
    }
    let touchesPublished = false;
    for (const assignment of touched) {
      const sectorId = this.sectorOf(db, assignment.employeeId);
      const status = this.statusOf(db, sectorId, assignment.date);
      if (status === 'closed') throw new ApiFailure(409, 'week_closed');
      touchesPublished ||= status === 'published';
    }
    const next = applyChange(db.assignments, change);
    // No rascunho dá para deixar um conflito para depois. Na escala publicada, não.
    const people = touched.map((a) => a.employeeId);
    const check = checkChange(createContext(db), db.assignments, next, people);
    if (touchesPublished && !check.allowed) throw new ApiFailure(422, 'has_blocks');
    db.assignments = next;
    const before = new Map(previous.map((a) => [a.id, a]));
    for (const assignment of change.upserts) {
      const old = before.get(assignment.id);
      this.logShift(call, old ? 'shift.changed' : 'shift.assigned', assignment, old);
    }
    const kept = new Set(change.upserts.map((a) => a.id));
    for (const old of previous) if (!kept.has(old.id)) this.logShift(call, 'shift.removed', old);
    return {
      weeks: [...weeks.values()].map((w) => this.advance(db, w.sectorId, w.weekStart)),
      violations: check.violations,
    };
  }

  private transition(call: Call, from: ScheduleStatus, to: ScheduleStatus): WeeksResult {
    const { db, user } = call;
    const { weeks } = call.body as WeekTransition;
    const context = createContext(db);
    const groups = groupByEmployee(db.assignments);
    for (const { sectorId, weekStart } of weeks) {
      if (!this.reaches(user, sectorId)) throw new ApiFailure(403, 'forbidden');
      if (this.statusOf(db, sectorId, weekStart) !== from) {
        throw new ApiFailure(409, from === 'draft' ? 'week_not_draft' : 'week_not_published');
      }
      this.assertCurrent(db, weeks, sectorId, weekStart);
      const weekEnd = addDays(weekStart, 6);
      const blocked = db.employees
        .filter((e) => e.sectorId === sectorId)
        .flatMap((e) => evaluateEmployee(context, e.id, groups.get(e.id) ?? []))
        .some((v) => v.severity === 'block' && v.date >= weekStart && v.date <= weekEnd);
      if (to === 'published' && blocked) throw new ApiFailure(422, 'has_blocks');
    }
    const moved = weeks.map(({ sectorId, weekStart }) => {
      this.log(call, to === 'published' ? 'week.published' : 'week.closed', {
        subject: db.sectors.find((s) => s.id === sectorId)?.name ?? '',
        sectorId,
        date: weekStart,
      });
      return this.advance(db, sectorId, weekStart, to);
    });
    return { weeks: moved };
  }

  // Trocas -------------------------------------------------------------------------------------

  private swaps({ db, user }: Call): SwapRequest[] {
    return db.swaps.filter((s) => {
      if (user.role === 'admin') return true;
      if (!this.reaches(user, this.sectorOf(db, s.requesterId))) return false;
      return (
        user.role === 'manager' ||
        s.requesterId === user.employeeId ||
        s.colleagueId === user.employeeId ||
        (s.type === 'offer' && s.status === 'pending')
      );
    });
  }

  private requestSwap(call: Call): SwapRequest {
    const { db, user } = call;
    const body = call.body as NewSwap;
    const assignment = db.assignments.find((a) => a.id === body.assignmentId);
    const other = db.assignments.find((a) => a.id === body.colleagueAssignmentId) ?? null;
    if (!assignment || assignment.employeeId !== user.employeeId)
      throw new ApiFailure(422, 'invalid');
    if (body.type === 'swap' && (!other || other.employeeId === user.employeeId)) {
      throw new ApiFailure(422, 'invalid');
    }
    for (const a of other ? [assignment, other] : [assignment]) {
      const sectorId = this.sectorOf(db, a.employeeId);
      if (!this.reaches(user, sectorId)) throw new ApiFailure(403, 'forbidden');
      if (this.statusOf(db, sectorId, a.date) !== 'published') {
        throw new ApiFailure(409, 'week_not_published');
      }
      if (a.date <= wallClock(this.now()).date) throw new ApiFailure(422, 'swap_past');
      const busy = db.swaps.some(
        (s) => isOpen(s) && (s.assignment.id === a.id || s.colleagueAssignment?.id === a.id),
      );
      if (busy) throw new ApiFailure(409, 'swap_open');
    }
    const swap: SwapRequest = {
      id: crypto.randomUUID(),
      type: body.type,
      requesterId: user.employeeId,
      assignment: { ...assignment },
      colleagueId: body.type === 'swap' ? (other?.employeeId ?? null) : null,
      colleagueAssignment: body.type === 'swap' && other ? { ...other } : null,
      status: 'pending',
      createdAt: this.now().toISOString(),
    };
    db.swaps.push(swap);
    this.logSwap(call, 'swap.requested', swap);
    return swap;
  }

  private actOnSwap(call: Call): SwapRequest {
    const { db, user, params } = call;
    const swap = db.swaps.find((s) => s.id === params['id']);
    const action = params['action'] as SwapAction;
    if (!swap || !(action in SWAP_RESULT)) throw new ApiFailure(404, 'not_found');
    // Primeiro quem pode; depois, se a ação ainda cabe na situação do pedido.
    const [status = swap.status] = SWAP_FROM[action];
    const sectorId = this.sectorOf(db, swap.requesterId);
    if (!swapActions({ ...swap, status }, user, sectorId).includes(action)) {
      throw new ApiFailure(403, 'forbidden');
    }
    if (!SWAP_FROM[action].includes(swap.status)) throw new ApiFailure(409, 'swap_transition');
    if (action === 'accept' || action === 'approve') this.assertFresh(db, swap);
    if (action === 'accept' && swap.type === 'offer') swap.colleagueId = user.employeeId;
    if (action === 'approve') {
      if (!checkSwap(createContext(db), db.assignments, swap).allowed) {
        throw new ApiFailure(422, 'has_blocks');
      }
      db.assignments = applySwap(db.assignments, swap);
      const starts = [swap.assignment, swap.colleagueAssignment].flatMap((a) =>
        a ? [weekStartOf(a.date)] : [],
      );
      for (const start of new Set(starts)) this.advance(db, sectorId as Id, start);
    }
    swap.status = SWAP_RESULT[action];
    this.logSwap(call, `swap.${SWAP_RESULT[action]}` as AuditAction, swap);
    return swap;
  }

  /** O gestor pode ter mudado um dos turnos, ou o dia pode ter passado, depois do pedido. */
  private assertFresh(db: Database, swap: SwapRequest): void {
    for (const saved of [swap.assignment, swap.colleagueAssignment]) {
      if (!saved) continue;
      const current = db.assignments.find((a) => a.id === saved.id);
      const same =
        current?.employeeId === saved.employeeId &&
        current.date === saved.date &&
        current.shiftId === saved.shiftId &&
        current.postId === saved.postId;
      if (!same) throw new ApiFailure(409, 'swap_stale');
      if (saved.date <= wallClock(this.now()).date) throw new ApiFailure(422, 'swap_past');
      if (this.statusOf(db, this.sectorOf(db, saved.employeeId), saved.date) === 'closed') {
        throw new ApiFailure(409, 'week_closed');
      }
    }
  }

  // Histórico ----------------------------------------------------------------------------------

  private audit({ db, user, query }: Call) {
    const group = query['group'];
    const items = db.audit.filter(
      (e) =>
        (user.role === 'admin' || (!!e.sectorId && user.sectorIds.includes(e.sectorId))) &&
        (!group || e.action.startsWith(`${group}.`)),
    );
    const offset = Number(query['offset'] ?? 0);
    const limit = Number(query['limit'] ?? 50);
    // O mais recente fica no fim da lista gravada.
    return { items: items.reverse().slice(offset, offset + limit), total: items.length };
  }

  private log(call: Call, action: AuditAction, entry: Partial<AuditEntry> & { subject: string }) {
    call.db.audit.push({
      id: crypto.randomUUID(),
      at: this.now().toISOString(),
      actorName: call.user.name,
      action,
      sectorId: null,
      detail: '',
      date: null,
      before: null,
      after: null,
      ...entry,
    });
    if (call.db.audit.length > MAX_AUDIT) call.db.audit.splice(0, call.db.audit.length - MAX_AUDIT);
  }

  private describe(db: Database, a: Assignment): string {
    const code = db.shifts.find((s) => s.id === a.shiftId)?.code ?? '?';
    return `${code} · ${db.posts.find((p) => p.id === a.postId)?.name ?? '?'}`;
  }

  private logShift(call: Call, action: AuditAction, assignment: Assignment, old?: Assignment) {
    const { db } = call;
    const name = (id: Id) => db.employees.find((e) => e.id === id)?.name ?? '';
    const from = old
      ? [
          old.employeeId === assignment.employeeId ? '' : name(old.employeeId),
          old.date === assignment.date ? '' : old.date,
          this.describe(db, old),
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
    this.log(call, action, {
      subject: name(assignment.employeeId),
      sectorId: this.sectorOf(db, assignment.employeeId) ?? null,
      date: assignment.date,
      detail: `${from ? `${from} → ` : ''}${this.describe(db, assignment)}`,
    });
  }

  private logSwap(call: Call, action: AuditAction, swap: SwapRequest) {
    const { db } = call;
    const name = (id: Id | null) => db.employees.find((e) => e.id === id)?.name;
    this.log(call, action, {
      subject: [name(swap.requesterId), name(swap.colleagueId)].filter(Boolean).join(' ↔ '),
      sectorId: this.sectorOf(db, swap.requesterId) ?? null,
      date: swap.assignment.date,
      detail: this.describe(db, swap.assignment),
    });
  }
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function match(pattern: string, path: string): Record<string, string> | null {
  const expected = pattern.split('/');
  const actual = path.split('/');
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (const [i, part] of expected.entries()) {
    const value = actual[i] as string;
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(value);
    else if (part !== value) return null;
  }
  return params;
}

function sectorOfPost(db: Database, postId: Id): Id | undefined {
  return db.posts.find((p) => p.id === postId)?.sectorId;
}

function labelOf(db: Database, item: object): string {
  if ('name' in item) return String(item.name);
  // Necessidade de cobertura não tem nome próprio.
  const { postId, shiftId } = item as { postId?: Id; shiftId?: Id };
  const post = db.posts.find((p) => p.id === postId)?.name ?? '';
  return `${post} · ${db.shifts.find((s) => s.id === shiftId)?.name ?? ''}`;
}

function isReferenced(db: Database, name: CollectionName, id: Id): boolean {
  switch (name) {
    case 'units':
      return db.sectors.some((s) => s.unitId === id);
    case 'sectors':
      return db.posts.some((p) => p.sectorId === id) || db.employees.some((e) => e.sectorId === id);
    case 'posts':
      return (
        db.needs.some((n) => n.postId === id) ||
        db.employees.some((e) => e.defaultPostId === id) ||
        db.assignments.some((a) => a.postId === id)
      );
    case 'skills':
      return [
        ...db.employees.map((e) => e.skillIds),
        ...db.posts.map((p) => p.requiredSkillIds),
        ...db.needs.map((n) => n.skillIds),
      ].some((ids) => ids.includes(id));
    case 'shifts':
      return db.needs.some((n) => n.shiftId === id) || db.assignments.some((a) => a.shiftId === id);
    case 'employees':
      return db.assignments.some((a) => a.employeeId === id);
    case 'needs':
      return false;
  }
}
