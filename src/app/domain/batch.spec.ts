import { fillCells } from './batch';
import { applyChange } from './changes';
import { createContext } from './rules/context';
import { evaluateSchedule } from './rules/engine';
import { data, work } from './testing/fixtures';
import { eachDay } from './time';

describe('preenchimento em lote', () => {
  const context = createContext(data());

  it('deixa de fora só o que a regra bloqueia', () => {
    const candidates = eachDay('2026-12-28', '2027-01-03').map((d) => work('ana', d));
    const result = fillCells(context, [], candidates);
    expect(result.placed).toBe(6);
    expect(result.skipped.map((a) => a.date)).toEqual(['2027-01-03']);
    const after = applyChange([], result.change);
    expect(evaluateSchedule(context, after)).toEqual([]);
  });

  it('limpa o período antes, então o turno antigo não atrapalha o novo', () => {
    const old = work('ana', '2026-12-28', 'T');
    const candidate = work('ana', '2026-12-29', 'M');
    expect(fillCells(context, [old], [candidate]).placed).toBe(0);
    const result = fillCells(context, [old], [candidate], [old.id]);
    expect(applyChange([old], result.change)).toEqual([candidate]);
  });
});
