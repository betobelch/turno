/** Modelos do domínio. Datas são dias de calendário (AAAA-MM-DD) e horas são HH:MM. */
export type Id = string;
export type IsoDate = string;
export type TimeOfDay = string;

export type UnitKind = 'garage' | 'hospital' | 'store' | 'other';

export interface Unit {
  id: Id;
  name: string;
  kind: UnitKind;
  city: string;
  /** Faixa contada como noturna nos relatórios desta unidade. */
  nightStart: TimeOfDay;
  nightEnd: TimeOfDay;
}

export interface Sector {
  id: Id;
  unitId: Id;
  name: string;
}

export interface Skill {
  id: Id;
  name: string;
}

export interface Post {
  id: Id;
  sectorId: Id;
  name: string;
  requiredSkillIds: Id[];
}

/** Período bloqueado. De propósito, não existe campo para o motivo. */
export interface Unavailability {
  id: Id;
  from: IsoDate;
  to: IsoDate;
}

export interface Employee {
  id: Id;
  name: string;
  role: string;
  sectorId: Id;
  /** Posto usado quando o turno é solto sem escolher outro. */
  defaultPostId: Id;
  weeklyHours: number;
  skillIds: Id[];
  /** Dias da semana de folga fixa: 0 é domingo e 6 é sábado. */
  fixedDaysOff: number[];
  unavailabilities: Unavailability[];
}

export const SHIFT_COLORS = ['mustard', 'terracotta', 'slate', 'moss', 'plum', 'teal'] as const;
export type ShiftColor = (typeof SHIFT_COLORS)[number];

export interface ShiftTemplate {
  id: Id;
  name: string;
  code: string;
  start: TimeOfDay;
  /** Menor ou igual ao início quer dizer que o turno termina no dia seguinte. */
  end: TimeOfDay;
  breakMinutes: number;
  color: ShiftColor;
}

export interface CoverageNeed {
  id: Id;
  postId: Id;
  shiftId: Id;
  weekdays: number[];
  quantity: number;
  /** Só conta para a cobertura quem tem todas estas habilidades. */
  skillIds: Id[];
}

export interface Assignment {
  id: Id;
  employeeId: Id;
  date: IsoDate;
  shiftId: Id;
  postId: Id;
}

export type ScheduleStatus = 'draft' | 'published' | 'closed';

/** Situação da escala de um setor em uma semana (sempre a partir de segunda-feira). */
export interface WeekSchedule {
  sectorId: Id;
  weekStart: IsoDate;
  status: ScheduleStatus;
  /** Sobe a cada mudança. Quem grava diz qual versão estava vendo. */
  version: number;
}

export type Severity = 'block' | 'warn';

export const RULE_IDS = [
  'minRest',
  'weeklyRest',
  'maxWeeklyHours',
  'maxConsecutiveDays',
  'requiredSkill',
  'unavailable',
] as const;
export type RuleId = (typeof RULE_IDS)[number];

export interface RuleSetting {
  rule: RuleId;
  unitId: Id;
  enabled: boolean;
  severity: Severity;
  /** Horas ou dias, conforme a regra. As que não têm parâmetro usam null. */
  value: number | null;
}

/** `overlap` não é configurável: ninguém faz dois turnos ao mesmo tempo. */
export type ViolationKind = RuleId | 'overlap';

export interface Violation {
  /** Identifica o mesmo problema antes e depois de uma mudança. */
  key: string;
  rule: ViolationKind;
  severity: Severity;
  employeeId: Id;
  /** Célula para onde o painel de pendências leva. */
  date: IsoDate;
  assignmentIds: Id[];
  /** Quanto passou do limite. Serve para saber se uma mudança piora o problema. */
  excess: number;
  /** Minutos ou dias medidos e o limite na mesma unidade; ausentes quando não se aplicam. */
  actual?: number;
  limit?: number;
  otherDate?: IsoDate;
  missingSkillIds?: Id[];
}

export type SwapStatus =
  'pending' | 'accepted' | 'approved' | 'rejected' | 'declined' | 'cancelled';

export interface SwapRequest {
  id: Id;
  /** `swap` troca com um colega; `offer` entrega o turno a quem aceitar. */
  type: 'swap' | 'offer';
  requesterId: Id;
  assignment: Assignment;
  /** Em ofertas, fica nulo até alguém aceitar. */
  colleagueId: Id | null;
  colleagueAssignment: Assignment | null;
  status: SwapStatus;
  createdAt: string;
}

export type Role = 'admin' | 'manager' | 'employee';

export interface SessionUser {
  id: Id;
  name: string;
  role: Role;
  /** O primeiro setor do gestor, ou o do funcionário. O administrador vê todos. */
  sectorId: Id | null;
  sectorIds: Id[];
  employeeId: Id | null;
}

export type AuditAction =
  | 'shift.assigned'
  | 'shift.removed'
  | 'shift.changed'
  | 'week.published'
  | 'week.closed'
  | 'swap.requested'
  | 'swap.accepted'
  | 'swap.declined'
  | 'swap.cancelled'
  | 'swap.approved'
  | 'swap.rejected'
  | 'catalog.created'
  | 'catalog.updated'
  | 'catalog.deleted'
  | 'rules.updated';

export interface AuditEntry {
  id: Id;
  at: string;
  actorName: string;
  action: AuditAction;
  sectorId: Id | null;
  /** Nomes no momento da ação, para o registro sobreviver a exclusões. */
  subject: string;
  detail: string;
  date: IsoDate | null;
  /** Valores antigos e novos. Só o servidor real os guarda. */
  before: unknown;
  after: unknown;
}
