import { createContext } from '../../domain/rules/context';
import { evaluateSchedule } from '../../domain/rules/engine';
import { addDays, eachDay } from '../../domain/time';
import type { Assignment, SwapRequest } from '../../domain/models';
import type { AuditPage, Catalog, ScheduleResponse } from '../api/contracts';
import { MockBackend } from './mock-backend';
import { type Database, createSeed } from './seed';

// Terça-feira. A semana atual começa em 2026-12-28 e o rascunho em 2027-01-11.
const NOW = new Date(2026, 11, 29, 10, 0);
const DRAFT = '2027-01-11';
const NEXT = '2027-01-04';

function setup() {
  let db: Database | null = null;
  const backend = new MockBackend(
    { load: () => db && structuredClone(db), save: (value) => (db = structuredClone(value)) },
    () => NOW,
  );
  const as =
    (account: string) =>
    <T = unknown>(method: string, path: string, body: unknown = null, query = {}) => {
      const { status, body: data } = backend.handle({
        method,
        path,
        body,
        query,
        token: `demo.${account}`,
      });
      return { status, data: data as T, code: (data as { code?: string } | null)?.code };
    };
  return {
    admin: as('admin'),
    manager: as('manager'),
    caio: as('norte-operacao-01'),
    rosana: as('norte-operacao-04'),
    nobody: as('ninguem'),
  };
}

describe('dados de demonstração', () => {
  // Em qualquer dia da semana, a escala publicada precisa estar limpa e o rascunho com conflitos.
  it.each(eachDay('2026-12-28', '2027-01-03'))('são coerentes quando hoje é %s', (today) => {
    const db = createSeed(today, NOW.toISOString());
    expect(db.employees).toHaveLength(40);
    expect(new Set(db.employees.map((e) => e.name)).size).toBe(40);
    const found = evaluateSchedule(createContext(db), db.assignments);
    expect(found.filter((v) => v.date < DRAFT)).toEqual([]);
    // A folga semanal não aparece: a semana seguinte está vazia e conta como descanso.
    expect(new Set(found.map((v) => v.rule))).toEqual(
      new Set(['minRest', 'maxWeeklyHours', 'maxConsecutiveDays', 'requiredSkill', 'unavailable']),
    );
  });
});

describe('perfis', () => {
  it('recusa quem não entrou e quem não tem o perfil', () => {
    const { nobody, caio, manager } = setup();
    expect(nobody('GET', '/catalog').status).toBe(401);
    expect(caio('POST', '/schedule/changes', { upserts: [], removals: [] }).status).toBe(403);
    expect(manager('POST', '/units', { name: 'X' }).status).toBe(403);
  });

  it('mostra ao funcionário só o setor dele, sem dados pessoais dos colegas', () => {
    const { caio } = setup();
    const { data } = caio<Catalog>('GET', '/catalog');
    expect(data.employees).toHaveLength(12);
    expect(data.employees.every((e) => e.unavailabilities.length === 0)).toBe(true);
    const schedule = caio<ScheduleResponse>('GET', '/schedule', null, {
      from: NEXT,
      to: '2027-01-17',
    });
    expect(schedule.data.assignments.every((a) => a.date < DRAFT)).toBe(true);
  });

  it('limita o gestor ao próprio setor', () => {
    const { manager, admin } = setup();
    const south = {
      id: 'x',
      employeeId: 'sul-operacao-01',
      date: '2027-01-18',
      shiftId: 'manha',
      postId: 'sul-patio',
    };
    const change = { upserts: [south], removals: [] };
    expect(manager('POST', '/schedule/changes', change).code).toBe('forbidden');
    expect(admin('POST', '/schedule/changes', change).status).toBe(200);
  });
});

describe('situação da semana', () => {
  const shift = (date: string, shiftId = 'manha'): Assignment => ({
    id: `novo-${date}`,
    employeeId: 'norte-operacao-01',
    date,
    shiftId,
    postId: 'norte-patio',
  });

  it('não altera semana fechada nem deixa conflito entrar na publicada', () => {
    const { manager } = setup();
    const put = (a: Assignment) =>
      manager('POST', '/schedule/changes', { upserts: [a], removals: [] });
    expect(put(shift('2026-12-26')).code).toBe('week_closed');
    // Caio trabalha na sexta de manhã: uma tarde no mesmo dia não dá o descanso.
    expect(put(shift('2027-01-08', 'tarde')).code).toBe('has_blocks');
    expect(put(shift('2027-01-09')).status).toBe(200);
  });

  it('só publica sem bloqueios, uma vez, e depois fecha', () => {
    const { manager } = setup();
    const week = (weekStart: string) => ({ sectorIds: ['norte-operacao'], weekStart });
    expect(manager('POST', '/schedule/publish', week(DRAFT)).code).toBe('has_blocks');
    expect(manager('POST', '/schedule/publish', week(NEXT)).code).toBe('week_not_draft');
    const empty = week(addDays(DRAFT, 7));
    expect(manager('POST', '/schedule/publish', empty).status).toBe(200);
    expect(manager('POST', '/schedule/close', empty).status).toBe(200);
    expect(manager('POST', '/schedule/close', empty).code).toBe('week_not_published');
  });
});

describe('trocas', () => {
  const ask = {
    type: 'swap',
    assignmentId: 'a-norte-operacao-01-2027-01-07',
    colleagueAssignmentId: 'a-norte-operacao-04-2027-01-09',
  };

  it('passa por pedido, aceite e aprovação, e muda a escala e o histórico', () => {
    const { caio, rosana, manager } = setup();
    const { data: swap } = caio<SwapRequest>('POST', '/swaps', ask);
    expect(manager('POST', `/swaps/${swap.id}/approve`).code).toBe('forbidden');
    expect(rosana('POST', `/swaps/${swap.id}/accept`).status).toBe(200);
    expect(manager('POST', `/swaps/${swap.id}/approve`).status).toBe(200);

    const { data } = manager<ScheduleResponse>('GET', '/schedule', null, {
      from: NEXT,
      to: '2027-01-10',
    });
    const owner = (id: string) => data.assignments.find((a) => a.id === id)?.employeeId;
    expect(owner(ask.assignmentId)).toBe('norte-operacao-04');
    expect(owner(ask.colleagueAssignmentId)).toBe('norte-operacao-01');

    const audit = manager<AuditPage>('GET', '/audit', null, { group: 'swap' });
    expect(audit.data.items.map((e) => [e.action, e.actorName])).toEqual([
      ['swap.approved', 'Marina Teixeira'],
      ['swap.accepted', 'Rosana Freire'],
      ['swap.requested', 'Caio Nogueira'],
    ]);
  });

  it('não aprova a troca que fere o descanso', () => {
    const { manager } = setup();
    expect(manager('POST', '/swaps/s-3/approve').code).toBe('has_blocks');
    expect(manager('POST', '/swaps/s-2/approve').status).toBe(200);
  });

  it('recusa pedido repetido, turno passado e turno que mudou depois do pedido', () => {
    const { caio, manager } = setup();
    expect(caio('POST', '/swaps', ask).status).toBe(200);
    expect(caio('POST', '/swaps', ask).code).toBe('swap_open');
    const today = {
      type: 'offer',
      assignmentId: 'a-norte-operacao-01-2026-12-29',
      colleagueAssignmentId: null,
    };
    expect(caio('POST', '/swaps', today).code).toBe('swap_past');
    manager('POST', '/schedule/changes', {
      upserts: [],
      removals: ['a-norte-operacao-02-2027-01-06'],
    });
    expect(manager('POST', '/swaps/s-2/approve').code).toBe('swap_stale');
  });
});

it('não exclui cadastro em uso', () => {
  const { admin } = setup();
  expect(admin('DELETE', '/shifts/manha').code).toBe('in_use');
  expect(admin('DELETE', '/sectors/norte-operacao').code).toBe('in_use');
  const { data } = admin<{ id: string }>('POST', '/skills', { name: 'Empilhadeira' });
  expect(admin('DELETE', `/skills/${data.id}`).status).toBe(200);
});

it('busca funcionário sem depender de acento', () => {
  const { admin } = setup();
  expect(admin<unknown[]>('GET', '/employees', null, { q: 'livia' }).data).toHaveLength(1);
});
