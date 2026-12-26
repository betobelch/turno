import type { SwapRequest } from '../models';
import { data, employee, only, rules, work } from '../testing/fixtures';
import { eachDay } from '../time';
import { createContext } from './context';
import { checkPlacement, checkSwap, evaluateSchedule } from './engine';

const context = createContext(data());

describe('checkPlacement', () => {
  it('explica por que o turno não pode ser solto', () => {
    const result = checkPlacement(
      context,
      [work('ana', '2026-12-28', 'T')],
      work('ana', '2026-12-29', 'M'),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations.map((v) => v.rule)).toEqual(['minRest']);
  });

  it('deixa soltar quando a regra só alerta', () => {
    const existing = eachDay('2026-12-28', '2026-12-31').map((d) => work('ana', d, 'P'));
    const result = checkPlacement(context, existing, work('ana', '2027-01-01', 'P'));
    expect(result).toMatchObject({ allowed: true, violations: [{ rule: 'maxWeeklyHours' }] });
  });

  it('não conta o turno de origem ao mover', () => {
    const monday = work('ana', '2026-12-28', 'T');
    const moved = { ...monday, date: '2026-12-29' };
    expect(checkPlacement(context, [monday], moved, monday.id).violations).toEqual([]);
  });

  it('substitui o turno que já está na célula', () => {
    const result = checkPlacement(
      context,
      [work('ana', '2026-12-28', 'M')],
      work('ana', '2026-12-28', 'P'),
    );
    expect(result).toEqual({ allowed: true, violations: [] });
  });

  it('não culpa a mudança por um problema antigo, mas acusa se ela piorar', () => {
    const consecutive = only('maxConsecutiveDays');
    const eight = eachDay('2026-12-28', '2027-01-04').map((d) => work('ana', d));
    expect(checkPlacement(consecutive, eight, work('ana', '2027-01-10')).violations).toEqual([]);
    expect(checkPlacement(consecutive, eight, work('ana', '2027-01-05')).violations).toMatchObject([
      { excess: 3 },
    ]);
    // Tirar o primeiro dia da sequência melhora a situação, embora ela passe a começar depois.
    const moved = { ...(eight[0] as (typeof eight)[0]), date: '2027-01-12' };
    expect(checkPlacement(consecutive, eight, moved, moved.id).violations).toEqual([]);
  });
});

describe('checkSwap', () => {
  const swap = (changes: Partial<SwapRequest>): SwapRequest => ({
    id: 's',
    type: 'swap',
    requesterId: 'ana',
    assignment: work('ana', '2026-12-29', 'M'),
    colleagueId: 'bia',
    colleagueAssignment: work('bia', '2026-12-30', 'M'),
    status: 'accepted',
    createdAt: '2026-12-26T10:00:00Z',
    ...changes,
  });

  it('aprova a troca que não fere nenhuma regra', () => {
    const request = swap({});
    const schedule = [request.assignment, work('bia', '2026-12-30', 'M')];
    expect(checkSwap(context, schedule, request)).toEqual({ allowed: true, violations: [] });
  });

  it('acusa o descanso do colega que recebe o turno', () => {
    const request = swap({ type: 'offer', colleagueAssignment: null });
    const schedule = [request.assignment, work('bia', '2026-12-28', 'T')];
    const result = checkSwap(context, schedule, request);
    expect(result.allowed).toBe(false);
    expect(result.violations).toMatchObject([{ rule: 'minRest', employeeId: 'bia' }]);
  });

  it('acusa quem pediu quando o problema é do lado dele', () => {
    const request = swap({});
    const schedule = [
      request.assignment,
      work('bia', '2026-12-30', 'M'),
      work('ana', '2026-12-30', 'P'),
    ];
    expect(checkSwap(context, schedule, request).violations).toMatchObject([
      { rule: 'overlap', employeeId: 'ana' },
    ]);
  });

  it('confere habilidade e indisponibilidade de quem assume', () => {
    const custom = createContext(
      data({
        employees: [
          employee('ana', { skillIds: ['cnh-d'] }),
          employee('bia', {
            unavailabilities: [{ id: 'x', from: '2026-12-29', to: '2026-12-29' }],
          }),
        ],
        rules,
      }),
    );
    const assignment = work('ana', '2026-12-29', 'M', 'patio');
    const request = swap({ type: 'offer', assignment, colleagueAssignment: null });
    expect(
      checkSwap(custom, [assignment], request)
        .violations.map((v) => v.rule)
        .sort(),
    ).toEqual(['requiredSkill', 'unavailable']);
  });
});

it('avalia a escala inteira em ordem de data', () => {
  const found = evaluateSchedule(context, [
    work('bia', '2027-01-05', 'T'),
    work('bia', '2027-01-06', 'M'),
    work('ana', '2026-12-28', 'T'),
    work('ana', '2026-12-29', 'M'),
  ]);
  expect(found.map((v) => v.date)).toEqual(['2026-12-29', '2027-01-06']);
});
