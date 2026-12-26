import { employee, data, only, rules, work } from '../testing/fixtures';
import { eachDay } from '../time';
import { createContext } from './context';
import { evaluateEmployee, evaluateSchedule } from './engine';

// 2026-12-28 é uma segunda-feira.
const week = eachDay('2026-12-28', '2027-01-03');
const run = (from: string, to: string, shift = 'M') =>
  eachDay(from, to).map((d) => work('ana', d, shift));

describe('descanso mínimo entre jornadas', () => {
  const context = only('minRest');

  it('acusa tarde seguida de manhã: 8 horas', () => {
    const [found, ...others] = evaluateEmployee(context, 'ana', [
      work('ana', '2026-12-28', 'T'),
      work('ana', '2026-12-29', 'M'),
    ]);
    expect(others).toEqual([]);
    expect(found).toMatchObject({
      rule: 'minRest',
      severity: 'block',
      date: '2026-12-29',
      otherDate: '2026-12-28',
      actual: 480,
      limit: 660,
      excess: 180,
    });
  });

  it('aceita o descanso exato e recusa um minuto a menos', () => {
    const shifts = [
      ...data().shifts,
      {
        id: 'E',
        name: 'E',
        code: 'E',
        start: '01:00',
        end: '05:00',
        breakMinutes: 0,
        color: 'teal' as const,
      },
      {
        id: 'F',
        name: 'F',
        code: 'F',
        start: '00:59',
        end: '05:00',
        breakMinutes: 0,
        color: 'teal' as const,
      },
    ];
    const custom = createContext(
      data({ shifts, rules: rules.filter((r) => r.rule === 'minRest') }),
    );
    const after = (id: string) => [work('ana', '2026-12-28', 'M'), work('ana', '2026-12-29', id)];
    expect(evaluateEmployee(custom, 'ana', after('E'))).toEqual([]);
    expect(evaluateEmployee(custom, 'ana', after('F'))).toHaveLength(1);
  });

  it('conta a partir do fim real do turno da noite, no dia seguinte', () => {
    const night = work('ana', '2026-12-28', 'N');
    expect(evaluateEmployee(context, 'ana', [night, work('ana', '2026-12-29', 'T')])).toMatchObject(
      [{ actual: 480 }],
    );
    expect(evaluateEmployee(context, 'ana', [night, work('ana', '2026-12-29', 'N')])).toEqual([]);
    expect(evaluateEmployee(context, 'ana', [night, work('ana', '2026-12-30', 'M')])).toEqual([]);
  });

  it('funciona na virada do ano', () => {
    const found = evaluateEmployee(context, 'ana', [
      work('ana', '2026-12-31', 'N'),
      work('ana', '2027-01-01', 'M'),
    ]);
    expect(found).toMatchObject([{ actual: 0, date: '2027-01-01', otherDate: '2026-12-31' }]);
  });
});

describe('folga semanal', () => {
  const context = only('weeklyRest');

  it('acusa sete dias de trabalho sem 24 horas seguidas', () => {
    // A segunda seguinte também tem turno, então não sobra uma pausa longa no domingo.
    const found = evaluateEmployee(context, 'ana', run('2026-12-28', '2027-01-04'));
    expect(found).toMatchObject([
      { rule: 'weeklyRest', actual: 960, limit: 1440, date: '2027-01-03' },
    ]);
  });

  it('aceita um dia livre no meio da semana', () => {
    const assignments = [...week, '2027-01-04']
      .filter((d) => d !== '2026-12-31')
      .map((d) => work('ana', d));
    expect(evaluateEmployee(context, 'ana', assignments)).toEqual([]);
  });

  it('conta inteira a folga que começa no domingo e termina na outra semana', () => {
    // Noites de segunda a sábado: sai domingo às 6h e só volta na segunda às 22h.
    const assignments = [...run('2026-12-28', '2027-01-02', 'N'), work('ana', '2027-01-04', 'N')];
    expect(evaluateEmployee(context, 'ana', assignments)).toEqual([]);
  });

  it('não aproveita a folga da semana anterior', () => {
    const assignments = [work('ana', '2026-12-26'), ...run('2026-12-28', '2027-01-04')];
    expect(evaluateEmployee(context, 'ana', assignments)).toHaveLength(1);
  });
});

describe('limite de horas por semana', () => {
  const context = only('maxWeeklyHours');

  it('desconta o intervalo: seis manhãs dão 42 horas e cabem no limite', () => {
    expect(evaluateEmployee(context, 'ana', run('2026-12-28', '2027-01-02'))).toEqual([]);
  });

  it('aponta o dia em que o limite estoura', () => {
    expect(evaluateEmployee(context, 'ana', run('2026-12-28', '2027-01-01', 'P'))).toMatchObject([
      { date: '2027-01-01', actual: 55 * 60, limit: 44 * 60, severity: 'warn' },
    ]);
  });

  it('separa as semanas, mesmo quando o mês muda no meio', () => {
    const assignments = [...run('2026-12-31', '2027-01-03', 'P'), work('ana', '2027-01-04', 'P')];
    expect(evaluateEmployee(context, 'ana', assignments)).toEqual([]);
  });
});

describe('limite de dias seguidos', () => {
  const context = only('maxConsecutiveDays');

  it('aceita seis e acusa o sétimo, atravessando semana, mês e ano', () => {
    expect(evaluateEmployee(context, 'ana', run('2026-12-29', '2027-01-03'))).toEqual([]);
    expect(evaluateEmployee(context, 'ana', run('2026-12-29', '2027-01-05'))).toMatchObject([
      { date: '2027-01-04', actual: 8, limit: 6, excess: 2 },
    ]);
  });

  it('recomeça a contagem depois de uma folga', () => {
    const assignments = [...run('2026-12-28', '2026-12-31'), ...run('2027-01-02', '2027-01-07')];
    expect(evaluateEmployee(context, 'ana', assignments)).toEqual([]);
  });
});

describe('habilidade obrigatória', () => {
  const people = [employee('ana', { skillIds: ['cnh-d'] }), employee('bia')];
  const context = createContext(
    data({ employees: people, rules: rules.filter((r) => r.rule === 'requiredSkill') }),
  );

  it('só deixa no posto quem tem a habilidade', () => {
    const on = (id: string, post: string) =>
      evaluateEmployee(context, id, [work(id, '2026-12-28', 'M', post)]);
    expect(on('ana', 'patio')).toEqual([]);
    expect(on('bia', 'portaria')).toEqual([]);
    expect(on('bia', 'patio')).toMatchObject([
      { rule: 'requiredSkill', missingSkillIds: ['cnh-d'] },
    ]);
  });
});

describe('funcionário indisponível', () => {
  const people = [
    employee('ana', { unavailabilities: [{ id: 'f', from: '2027-01-01', to: '2027-01-10' }] }),
    employee('bia', { fixedDaysOff: [0] }),
  ];
  const context = createContext(
    data({ employees: people, rules: rules.filter((r) => r.rule === 'unavailable') }),
  );
  const at = (id: string, date: string, shift = 'M') =>
    evaluateEmployee(context, id, [work(id, date, shift)]);

  it('bloqueia do primeiro ao último dia do período', () => {
    expect(at('ana', '2026-12-31')).toEqual([]);
    expect(at('ana', '2027-01-01')).toHaveLength(1);
    expect(at('ana', '2027-01-10')).toHaveLength(1);
    expect(at('ana', '2027-01-11')).toEqual([]);
  });

  it('bloqueia o turno da noite da véspera, que invade o período', () => {
    expect(at('ana', '2026-12-31', 'N')).toMatchObject([
      { date: '2026-12-31', otherDate: '2027-01-01' },
    ]);
  });

  it('respeita a folga fixa pelo dia em que o turno começa', () => {
    expect(at('bia', '2027-01-03')).toHaveLength(1);
    expect(at('bia', '2027-01-02', 'N')).toEqual([]);
  });
});

describe('configuração por unidade', () => {
  it('ignora regra desligada e respeita gravidade e parâmetro', () => {
    const pair = [work('ana', '2026-12-28', 'T'), work('ana', '2026-12-29', 'M')];
    const withRule = (changes: object) =>
      createContext(data({ rules: [{ ...(rules[0] as (typeof rules)[0]), ...changes }] }));
    expect(evaluateSchedule(withRule({ enabled: false }), pair)).toEqual([]);
    expect(evaluateSchedule(withRule({ value: 8 }), pair)).toEqual([]);
    expect(evaluateSchedule(withRule({ severity: 'warn' }), pair)).toMatchObject([
      { severity: 'warn' },
    ]);
    expect(evaluateSchedule(withRule({ unitId: 'outra' }), pair)).toEqual([]);
  });

  it('sempre acusa turnos sobrepostos, mesmo sem nenhuma regra ligada', () => {
    const none = createContext(data({ rules: [] }));
    const found = evaluateSchedule(none, [
      work('ana', '2026-12-28', 'M'),
      work('ana', '2026-12-28', 'P'),
    ]);
    expect(found).toMatchObject([{ rule: 'overlap', severity: 'block', excess: 420 }]);
  });
});
