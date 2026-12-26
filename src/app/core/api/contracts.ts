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

export interface WeekTransition {
  sectorIds: Id[];
  weekStart: IsoDate;
}

export interface DemoAccount {
  id: Id;
  name: string;
  role: Role;
  sectorName: string | null;
}

export interface LoginResponse {
  token: string;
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
  | 'forbidden'
  | 'not_found'
  | 'invalid'
  | 'in_use'
  | 'week_closed'
  | 'week_not_draft'
  | 'week_not_published'
  | 'has_blocks'
  | 'swap_open'
  | 'swap_past'
  | 'swap_stale'
  | 'simulated';

export interface ApiErrorBody {
  code: ApiErrorCode;
}
