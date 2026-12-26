import { applyChange, invertChange, placeChange } from './changes';
import { coverageOn } from './coverage';
import type { CoverageNeed, SwapRequest } from './models';
import { patternDays } from './patterns';
import { presenceAt } from './presence';
import { nightMinutes, reportByEmployee, toCsv } from './reports';
import { swapActions } from './swaps';
import { employee, shifts, work } from './testing/fixtures';
import { DAY, dayNumber } from './time';

const shiftMap = new Map(shifts.map((s) => [s.id, s]));
const night = { nightStart: '22:00', nightEnd: '05:00' };

describe('cobertura', () => {
  const need = (postId: string, quantity: number, skillIds: string[] = []): CoverageNeed => ({
    id: postId,
    postId,
    shiftId: 'M',
    weekdays: [1, 2, 3, 4, 5],
    quantity,
    skillIds,
  });
  const people = new Map([
    ['ana', employee('ana', { skillIds: ['cnh-d'] })],
    ['bia', employee('bia')],
  ]);
  const today = [work('ana', '2026-12-28', 'M', 'patio'), work('bia', '2026-12-28', 'M', 'patio')];

  it('só conta quem tem a habilidade pedida', () => {
    expect(coverageOn('2026-12-28', [need('patio', 2, ['cnh-d'])], today, people)).toMatchObject([
      { needed: 2, filled: 1, missing: 1, extra: 0 },
    ]);
  });

  it('não deixa a sobra de um posto esconder a falta de outro', () => {
    const needs = [need('patio', 1), need('portaria', 1)];
    expect(coverageOn('2026-12-28', needs, today, people)).toMatchObject([
      { needed: 2, filled: 1, missing: 1, extra: 1 },
    ]);
  });

  it('ignora os dias sem necessidade', () => {
    expect(coverageOn('2027-01-03', [need('patio', 2)], today, people)).toEqual([]);
  });
});

describe('padrões de escala', () => {
  it('gera 5x2, 6x1 e 12x36', () => {
    const days = (id: '5x2' | '6x1' | '12x36', offset = 0) =>
      patternDays(id, '2026-12-28', '2027-01-03', offset).map((d) => d.slice(-2));
    expect(days('5x2')).toEqual(['28', '29', '30', '31', '01']);
    expect(days('6x1')).toHaveLength(6);
    expect(days('12x36')).toEqual(['28', '30', '01', '03']);
    expect(days('12x36', 1)).toEqual(['29', '31', '02']);
  });
});

describe('mudanças na escala', () => {
  const monday = work('ana', '2026-12-28', 'M');
  const tuesday = work('ana', '2026-12-29', 'M');

  it('volta ao estado anterior ao aplicar o inverso', () => {
    const before = [monday, tuesday];
    const change = placeChange(before, [{ ...monday, date: '2026-12-29' }]);
    const after = applyChange(before, change);
    expect(after).toEqual([{ ...monday, date: '2026-12-29' }]);
    const restored = applyChange(after, invertChange(before, change));
    expect(new Set(restored)).toEqual(new Set(before));
  });
});

describe('quem está de plantão', () => {
  const at = (date: string, hour: number) => dayNumber(date) * DAY + hour * 60;
  const schedule = [
    work('ana', '2026-12-31', 'N'),
    work('bia', '2027-01-01', 'M'),
    work('caio', '2027-01-01', 'T'),
  ];

  it('mantém o turno da noite depois da meia-noite, na virada do ano', () => {
    const { working, next } = presenceAt(at('2027-01-01', 2), schedule, shiftMap);
    expect(working.map((i) => i.assignment.employeeId)).toEqual(['ana']);
    expect(next.map((i) => i.assignment.employeeId)).toEqual(['bia']);
  });

  it('troca a equipe no minuto exato da virada de turno', () => {
    const { working } = presenceAt(at('2027-01-01', 6), schedule, shiftMap);
    expect(working.map((i) => i.assignment.employeeId)).toEqual(['bia']);
  });
});

describe('relatórios', () => {
  it('soma as horas dentro da faixa noturna', () => {
    expect(nightMinutes('2026-12-31', { start: '22:00', end: '06:00' }, night)).toBe(420);
    expect(nightMinutes('2026-12-31', { start: '04:00', end: '12:00' }, night)).toBe(60);
    expect(nightMinutes('2026-12-31', { start: '06:00', end: '14:00' }, night)).toBe(0);
  });

  it('conta horas, folgas e trocas aprovadas só do período', () => {
    const swap = {
      id: 's',
      type: 'offer',
      requesterId: 'ana',
      colleagueId: 'bia',
      assignment: work('ana', '2026-12-29'),
      colleagueAssignment: null,
      status: 'approved',
      createdAt: '',
    } satisfies SwapRequest;
    const [ana] = reportByEmployee({
      from: '2026-12-28',
      to: '2027-01-03',
      employees: [employee('ana')],
      assignments: [
        work('ana', '2026-12-27'),
        work('ana', '2026-12-28'),
        work('ana', '2026-12-30', 'N'),
      ],
      shifts: shiftMap,
      swaps: [swap, { ...swap, status: 'rejected' }],
      nightOf: () => night,
    });
    expect(ana).toMatchObject({
      shifts: 2,
      workedMinutes: 840,
      nightMinutes: 420,
      daysOff: 5,
      swaps: 1,
    });
  });

  it('protege o CSV de fórmulas e separadores', () => {
    expect(toCsv([['=SOMA(A1)', 'a;b', 'diz "oi"', 7.5]])).toBe(
      '\uFEFF\'=SOMA(A1);"a;b";"diz ""oi""";7,5\r\n',
    );
  });
});

describe('ações em um pedido de troca', () => {
  const swap = {
    id: 's',
    type: 'swap',
    requesterId: 'ana',
    colleagueId: 'bia',
    assignment: work('ana', '2026-12-29'),
    colleagueAssignment: work('bia', '2026-12-30'),
    status: 'pending',
    createdAt: '',
  } satisfies SwapRequest;
  const person = (employeeId: string) => ({
    role: 'employee' as const,
    sectorIds: ['setor'],
    employeeId,
  });
  const manager = { role: 'manager' as const, sectorIds: ['setor'], employeeId: null };

  it('separa quem pede, quem responde e quem aprova', () => {
    expect(swapActions(swap, person('ana'), 'setor')).toEqual(['cancel']);
    expect(swapActions(swap, person('bia'), 'setor')).toEqual(['accept', 'decline']);
    expect(swapActions(swap, person('caio'), 'setor')).toEqual([]);
    expect(swapActions(swap, manager, 'setor')).toEqual([]);
  });

  it('só chega ao gestor do setor depois do aceite', () => {
    const accepted = { ...swap, status: 'accepted' as const };
    expect(swapActions(accepted, manager, 'setor')).toEqual(['approve', 'reject']);
    expect(swapActions(accepted, manager, 'outro')).toEqual([]);
    expect(swapActions({ ...swap, status: 'approved' }, manager, 'setor')).toEqual([]);
  });

  it('deixa qualquer colega do setor aceitar uma oferta', () => {
    const offer = { ...swap, type: 'offer' as const, colleagueId: null, colleagueAssignment: null };
    expect(swapActions(offer, person('caio'), 'setor')).toEqual(['accept']);
    expect(swapActions(offer, { ...person('caio'), sectorIds: ['outro'] }, 'setor')).toEqual([]);
  });
});
