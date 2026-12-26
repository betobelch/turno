import {
  Observable,
  distinctUntilChanged,
  fromEvent,
  map,
  NEVER,
  startWith,
  switchMap,
  timer,
} from 'rxjs';

/** Emite na hora e a cada intervalo, só com a aba visível. Ao voltar para ela, emite de novo. */
export function whileVisible(intervalMs: number, page: Document = document): Observable<number> {
  return fromEvent(page, 'visibilitychange').pipe(
    startWith(null),
    map(() => page.visibilityState === 'visible'),
    distinctUntilChanged(),
    switchMap((visible) => (visible ? timer(0, intervalMs) : NEVER)),
  );
}
