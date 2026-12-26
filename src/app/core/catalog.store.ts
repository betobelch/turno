import { Injectable, computed, inject, signal } from '@angular/core';
import { type Observable, tap } from 'rxjs';
import type { Id, RuleSetting } from '../domain/models';
import { createContext } from '../domain/rules/context';
import { Api } from './api/api';
import { Session } from './auth/session';
import type { Catalog, CollectionName } from './api/contracts';

const EMPTY: Catalog = {
  units: [],
  sectors: [],
  posts: [],
  skills: [],
  employees: [],
  shifts: [],
  needs: [],
  rules: [],
};

const byId = <T extends { id: Id }>(items: readonly T[]): ReadonlyMap<Id, T> =>
  new Map(items.map((item) => [item.id, item]));

/**
 * Cadastros usados por todas as telas: carregados uma vez por sessão e atualizados quando um
 * formulário grava. O estado de cada funcionalidade fica no store dela, não aqui.
 */
@Injectable({ providedIn: 'root' })
export class CatalogStore {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly data = signal<Catalog>(EMPTY);
  private readonly status = signal<'idle' | 'loading' | 'ready' | 'failed'>('idle');

  readonly ready = computed(() => this.status() === 'ready');
  readonly failed = computed(() => this.status() === 'failed');

  readonly units = computed(() => this.data().units);
  readonly sectors = computed(() => this.data().sectors);
  readonly posts = computed(() => this.data().posts);
  readonly skills = computed(() => this.data().skills);
  readonly employees = computed(() => this.data().employees);
  readonly shifts = computed(() => this.data().shifts);
  readonly needs = computed(() => this.data().needs);
  readonly rules = computed(() => this.data().rules);

  readonly sectorById = computed(() => byId(this.sectors()));
  readonly postById = computed(() => byId(this.posts()));
  readonly skillById = computed(() => byId(this.skills()));
  readonly employeeById = computed(() => byId(this.employees()));
  readonly shiftById = computed(() => byId(this.shifts()));
  readonly unitById = computed(() => byId(this.units()));

  /** Setores que a pessoa alcança: todos, para o administrador. */
  readonly ownSectors = computed(() => {
    const user = this.session.user();
    return user?.role === 'admin'
      ? this.sectors()
      : this.sectors().filter((s) => user?.sectorIds.includes(s.id));
  });
  readonly ownUnits = computed(() => {
    const ids = new Set(this.ownSectors().map((s) => s.unitId));
    return this.session.role() === 'admin'
      ? this.units()
      : this.units().filter((u) => ids.has(u.id));
  });

  readonly ruleContext = computed(() => createContext(this.data()));

  load(): void {
    if (this.status() === 'loading') return;
    this.status.set('loading');
    this.api.catalog().subscribe({
      next: (catalog) => {
        this.data.set(catalog);
        this.status.set('ready');
      },
      error: () => this.status.set('failed'),
    });
  }

  clear(): void {
    this.data.set(EMPTY);
    this.status.set('idle');
  }

  save<K extends CollectionName>(
    name: K,
    item: Omit<Catalog[K][number], 'id'>,
    id?: Id,
  ): Observable<Catalog[K][number]> {
    return this.api.save<Catalog[K][number]>(name, item, id).pipe(
      tap((saved) => {
        this.data.update((data) => {
          const list = data[name] as { id: Id }[];
          return {
            ...data,
            [name]: id ? list.map((i) => (i.id === id ? saved : i)) : [...list, saved],
          };
        });
        // Unidade nova nasce com regras criadas pelo servidor.
        if (name === 'units' && !id) this.load();
      }),
    );
  }

  remove(name: CollectionName, id: Id): Observable<null> {
    return this.api.remove(name, id).pipe(
      tap(() =>
        this.data.update((data) => ({
          ...data,
          [name]: (data[name] as { id: Id }[]).filter((i) => i.id !== id),
        })),
      ),
    );
  }

  saveRules(unitId: Id, rules: RuleSetting[]): Observable<RuleSetting[]> {
    return this.api.saveRules(unitId, rules).pipe(
      tap((saved) =>
        this.data.update((data) => ({
          ...data,
          rules: [...data.rules.filter((r) => r.unitId !== unitId), ...saved],
        })),
      ),
    );
  }
}
