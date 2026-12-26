import type { ChangeSet } from '../../domain/changes';
import type {
  Assignment,
  AuditEntry,
  CoverageNeed,
  Employee,
  Id,
  IsoDate,
  Post,
  Role,
  RuleSetting,
  Sector,
  SessionUser,
  ShiftTemplate,
  Skill,
  Unit,
  Violation,
  WeekSchedule,
} from '../../domain/models';

/** Formatos trocados com a API. O contrato completo está em docs/openapi.yaml. */
export interface Catalog {
  units: Unit[];
  sectors: Sector[];
  posts: Post[];
  skills: Skill[];
  employees: Employee[];
  shifts: ShiftTemplate[];
  needs: CoverageNeed[];
  rules: RuleSetting[];
}

/** Cadastros com as mesmas operações de criar, alterar e excluir. */
export type CollectionName = Exclude<keyof Catalog, 'rules'>;

export interface ScheduleResponse {
  assignments: Assignment[];
  /** Semanas sem registro são rascunhos. */
  weeks: WeekSchedule[];
}

/** A semana e a versão que a pessoa estava vendo. Nula se ela ainda não tem registro. */
export interface WeekRef {
  sectorId: Id;
  weekStart: IsoDate;
  version: number | null;
}

export interface ScheduleChange extends ChangeSet {
  weeks: WeekRef[];
}

export interface ChangeResult {
  weeks: WeekSchedule[];
  violations: Violation[];
}

export interface WeekTransition {
  weeks: WeekRef[];
}

export interface WeeksResult {
  weeks: WeekSchedule[];
}

export interface DemoAccount {
  id: Id;
  email: string;
  name: string;
  role: Role;
  sectorName: string | null;
}

export interface LoginResponse {
  token: string;
  /** Vale uma vez: cada renovação devolve outro. */
  refreshToken: string;
  /** Segundos até o token vencer. */
  expiresIn: number;
  user: SessionUser;
}

export interface NewSwap {
  type: 'swap' | 'offer';
  assignmentId: Id;
  colleagueAssignmentId: Id | null;
}

export interface AuditPage {
  items: AuditEntry[];
  total: number;
}

export type ApiErrorCode =
  | 'unauthorized'
  | 'bad_credentials'
  | 'forbidden'
  | 'not_found'
  | 'invalid'
  | 'in_use'
  | 'week_closed'
  | 'week_not_draft'
  | 'week_not_published'
  | 'version_conflict'
  | 'has_blocks'
  | 'swap_open'
  | 'swap_past'
  | 'swap_stale'
  | 'swap_transition'
  | 'internal'
  | 'simulated';

export interface ApiErrorBody {
  code: ApiErrorCode;
  /** Explicação em português, com nomes e datas. Só o servidor real manda. */
  detail?: string;
}
