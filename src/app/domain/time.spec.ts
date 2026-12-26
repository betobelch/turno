import {
  addDays,
  eachDay,
  monthRange,
  shiftInterval,
  spanMinutes,
  wallClock,
  weekStartOf,
  weekdayOf,
} from './time';

describe('calendário', () => {
  it('atravessa mês, ano e 29 de fevereiro', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(eachDay('2026-02-27', '2026-03-02')).toHaveLength(4);
  });

  it('começa a semana na segunda-feira, inclusive para o domingo', () => {
    expect(weekdayOf('2027-01-03')).toBe(0);
    expect(weekStartOf('2027-01-03')).toBe('2026-12-28');
    expect(weekStartOf('2026-12-28')).toBe('2026-12-28');
  });

  it('dá o primeiro e o último dia do mês', () => {
    expect(monthRange('2027-02-10')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(monthRange('2026-12-10')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('entende turnos que viram a noite', () => {
    expect(spanMinutes({ start: '22:00', end: '06:00' })).toBe(480);
    expect(spanMinutes({ start: '07:00', end: '07:00' })).toBe(1440);
    const night = shiftInterval('2026-12-31', { start: '22:00', end: '06:00' });
    const morning = shiftInterval('2027-01-01', { start: '06:00', end: '14:00' });
    expect(morning.start - night.end).toBe(0);
  });

  it('usa a hora local do navegador como hora de parede', () => {
    expect(wallClock(new Date(2027, 0, 4, 9, 5))).toMatchObject({
      date: '2027-01-04',
      time: '09:05',
    });
  });
});
