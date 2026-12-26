import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';
import { Api } from '../../core/api/api';
import { Session } from '../../core/auth/session';
import { CatalogStore } from '../../core/catalog.store';
import { Clock } from '../../core/clock';
import { I18n } from '../../core/i18n/i18n';
import { whileVisible } from '../../core/polling';
import { coverageOn } from '../../domain/coverage';
import type { Assignment } from '../../domain/models';
import { presenceAt, type PresenceItem } from '../../domain/presence';
import { DAY, addDays, dayNumber, shiftInterval } from '../../domain/time';
import { Icon } from '../../shared/ui/icon';
import { LoadState } from '../../shared/ui/load-state';
import { Magnet } from '../../shared/ui/magnet';

const REFRESH_MS = 30_000;

@Component({
  selector: 'tn-day-panel',
  imports: [Icon, LoadState, Magnet],
  templateUrl: './day-panel.html',
  styleUrl: './day-panel.scss',
})
export class DayPanel {
  /** Vem da URL. */
  readonly unidade = input<string>();

  private readonly api = inject(Api);
  private readonly clock = inject(Clock);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly catalog = inject(CatalogStore);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly hours = [0, 3, 6, 9, 12, 15, 18, 21];

  protected readonly fixedSector = this.session.user()?.sectorId ?? null;
  protected readonly unitId = computed(() => {
    const own = this.catalog.sectorById().get(this.fixedSector ?? '')?.unitId;
    const asked = this.unidade() ?? '';
    return (
      own ?? (this.catalog.unitById().has(asked) ? asked : (this.catalog.units()[0]?.id ?? ''))
    );
  });

  protected readonly retry = new Subject<void>();
  protected readonly failed = signal(false);
  /** Cada volta lê o relógio e a escala juntos. Uma falha mantém o último quadro na tela. */
  protected readonly snapshot = toSignal(
    combineLatest([
      toObservable(this.unitId),
      whileVisible(REFRESH_MS),
      this.retry.pipe(startWith(undefined)),
    ]).pipe(
      switchMap(([unitId]) => {
        const now = this.clock.wall();
        return this.api
          .schedule({ unitId, from: addDays(now.date, -1), to: addDays(now.date, 1) })
          .pipe(
            map(({ assignments, weeks }) => {
              this.failed.set(false);
              const published = new Set(
                weeks.filter((w) => w.status !== 'draft').map((w) => w.sectorId),
              );
              return { now, assignments, published: published.size > 0 };
            }),
            catchError(() => {
              this.failed.set(true);
              return of(null);
            }),
          );
      }),
      // Mantém o anterior quando a leitura falha.
      map((next) => (this.last = next ?? this.last)),
      takeUntilDestroyed(),
    ),
    { initialValue: null },
  );
  private last: {
    now: ReturnType<Clock['wall']>;
    assignments: Assignment[];
    published: boolean;
  } | null = null;

  private readonly posts = computed(() =>
    this.catalog.posts().filter((p) => {
      const sector = this.catalog.sectorById().get(p.sectorId);
      return (
        sector?.unitId === this.unitId() && (!this.fixedSector || sector.id === this.fixedSector)
      );
    }),
  );

  private readonly presence = computed(() => {
    const data = this.snapshot();
    return data
      ? presenceAt(data.now.minute, data.assignments, this.catalog.shiftById())
      : { working: [], next: [] };
  });
  protected readonly working = computed(() => this.byPost(this.presence().working));
  protected readonly next = computed(() => this.byPost(this.presence().next));
  protected readonly nextShift = computed(() => this.presence().next[0]?.shift);

  /** Faltas dos turnos de hoje que ainda não terminaram, incluindo a noite que veio de ontem. */
  protected readonly gaps = computed(() => {
    const data = this.snapshot();
    if (!data) return [];
    const { date, minute } = data.now;
    const posts = new Set(this.posts().map((p) => p.id));
    const needs = this.catalog.needs().filter((n) => posts.has(n.postId));
    return [addDays(date, -1), date].flatMap((day) =>
      coverageOn(day, needs, data.assignments, this.catalog.employeeById()).flatMap((c) => {
        const shift = this.catalog.shiftById().get(c.shiftId);
        if (!shift) return [];
        const { start, end } = shiftInterval(day, shift);
        if (end <= minute) return [];
        return c.needs
          .filter(({ need, scheduled }) => scheduled < need.quantity)
          .map(({ need, scheduled }) => ({
            key: `${day}|${need.id}`,
            shift,
            post: this.catalog.postById().get(need.postId)?.name ?? '',
            missing: need.quantity - scheduled,
            running: start <= minute,
          }));
      }),
    );
  });

  /** A linha do dia: uma faixa por pessoa, recortada entre 0h e 24h de hoje. */
  protected readonly lanes = computed(() => {
    const data = this.snapshot();
    if (!data) return [];
    const start = dayNumber(data.now.date) * DAY;
    const percent = (minute: number) => (Math.max(0, Math.min(DAY, minute - start)) / DAY) * 100;
    const items = data.assignments
      .flatMap((assignment) => {
        const shift = this.catalog.shiftById().get(assignment.shiftId);
        return shift ? [{ assignment, shift, ...shiftInterval(assignment.date, shift) }] : [];
      })
      .filter((i) => i.end > start && i.start < start + DAY)
      .sort((a, b) => a.start - b.start);
    return this.byPost(items).map((group) => ({
      ...group,
      people: group.people.map((p) => ({
        ...p,
        left: percent(p.item.start),
        width: percent(p.item.end) - percent(p.item.start),
      })),
    }));
  });
  protected readonly nowPercent = computed(() => {
    const now = this.snapshot()?.now;
    return now ? ((now.minute - dayNumber(now.date) * DAY) / DAY) * 100 : 0;
  });

  private byPost(items: readonly PresenceItem[]) {
    return this.posts()
      .map((post) => ({
        post,
        people: items
          .filter((i) => i.assignment.postId === post.id)
          .map((item) => ({
            item,
            name: this.catalog.employeeById().get(item.assignment.employeeId)?.name ?? '',
          })),
      }))
      .filter((group) => group.people.length > 0);
  }

  protected chooseUnit(unidade: string): void {
    void this.router.navigate([], { queryParams: { unidade } });
  }
}
