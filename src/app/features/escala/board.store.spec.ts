import { TestBed } from '@angular/core/testing';
import { DRAFT, providers, signIn } from '../../../testing/setup';
import { Simulation } from '../../core/mock/simulation';
import { addDays } from '../../domain/time';
import { BoardStore, type Held, cellKey } from './board.store';

const CAIO = 'norte-operacao-01';
const EMPTY_WEEK = addDays(DRAFT, 7);
const morning: Held = { shiftId: 'manha', postId: '', origin: null, copy: false };

async function open(date: string) {
  TestBed.configureTestingModule({ providers: [...providers(), BoardStore] });
  await signIn('manager');
  const store = TestBed.inject(BoardStore);
  store.query.set({ unitId: 'norte', sectorId: '', role: '', skillId: '', view: 'week', date });
  await vi.waitFor(() => expect(store.status()).toBe('ready'));
  const cell = (id: string, day: string) =>
    store
      .rows()
      .find((r) => r.employee.id === id)
      ?.cells.find((c) => c.key === cellKey(id, day));
  return { store, cell };
}

describe('BoardStore', () => {
  it('coloca, desfaz e refaz, e a gravação chega ao servidor', async () => {
    const { store, cell } = await open(EMPTY_WEEK);
    expect(store.place(morning, CAIO, EMPTY_WEEK)?.postId).toBe('norte-patio');
    // A tela muda na hora, antes da resposta.
    expect(cell(CAIO, EMPTY_WEEK)?.items).toHaveLength(1);
    expect(store.pendingSaves()).toBe(1);

    store.undo();
    expect(cell(CAIO, EMPTY_WEEK)?.items).toHaveLength(0);
    store.redo();
    await store.flush();
    expect(store.pendingSaves()).toBe(0);

    store.reload();
    await vi.waitFor(() => expect(store.status()).toBe('ready'));
    expect(cell(CAIO, EMPTY_WEEK)?.items).toHaveLength(1);
  });

  it('não coloca turno bloqueado por regra', async () => {
    const { store } = await open(EMPTY_WEEK);
    store.place({ ...morning, shiftId: 'tarde' }, CAIO, EMPTY_WEEK);
    expect(store.place(morning, CAIO, addDays(EMPTY_WEEK, 1))).toBeNull();
  });

  it('guarda a edição quando a rede falha e grava na nova tentativa', async () => {
    const { store, cell } = await open(EMPTY_WEEK);
    const simulation = TestBed.inject(Simulation);
    simulation.configure({ latencyMs: 0, errorRate: 1 });
    store.place(morning, CAIO, EMPTY_WEEK);
    await store.flush();
    expect(store.saveFailed()).toBe(true);
    expect(cell(CAIO, EMPTY_WEEK)?.items).toHaveLength(1);

    simulation.configure({ latencyMs: 0, errorRate: 0 });
    await store.flush();
    expect(store.saveFailed()).toBe(false);
    expect(store.pendingSaves()).toBe(0);
  });

  it('aplica 5x2 escalonado sem criar nenhum bloqueio', async () => {
    const { store } = await open(EMPTY_WEEK);
    const people = store.employees().map((e) => e.id);
    store.applyPattern({
      employeeIds: people,
      pattern: '5x2',
      shiftId: 'manha',
      from: EMPTY_WEEK,
      to: addDays(EMPTY_WEEK, 6),
      stagger: true,
    });
    expect(store.rows().some((r) => r.minutes > 0)).toBe(true);
    expect(store.blocksIn(['norte-operacao'])).toEqual([]);
    // Sem isto, a gravação cairia no armazenamento do teste seguinte.
    await store.flush();
  });

  it('copia a semana para a seguinte e desfaz em um passo', async () => {
    const { store, cell } = await open(DRAFT);
    store.copyWeek([CAIO]);
    store.query.update((q) => q && { ...q, date: EMPTY_WEEK });
    await vi.waitFor(() => expect(store.status()).toBe('ready'));
    expect(cell(CAIO, EMPTY_WEEK)?.items[0]?.shift.code).toBe('M');
    store.undo();
    expect(store.rows().every((r) => r.minutes === 0)).toBe(true);
    await store.flush();
  });

  it('aponta as pendências do rascunho e não deixa mexer em semana fechada', async () => {
    const { store, cell } = await open(DRAFT);
    expect(store.violations().filter((v) => v.severity === 'block')).toHaveLength(5);
    store.query.update((q) => q && { ...q, date: '2026-12-22' });
    await vi.waitFor(() => expect(store.boardStatus()).toBe('closed'));
    expect(cell(CAIO, '2026-12-22')?.locked).toBe(true);
    expect(store.check(morning, CAIO, '2026-12-22')).toBeNull();
  });
});
