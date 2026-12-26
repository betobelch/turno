import { Injectable, inject } from '@angular/core';
import { type Observable, defer, finalize, map, shareReplay, tap, throwError } from 'rxjs';
import { Api } from '../api/api';
import { Session } from './session';

/**
 * Troca o token vencido por um novo. O token de renovação vale uma vez só: requisições que
 * vencem juntas esperam a mesma troca em vez de disputar.
 */
@Injectable({ providedIn: 'root' })
export class Renewal {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private running: Observable<string> | null = null;

  /** `expired` é o token recusado. Se outra requisição já o trocou, devolve o atual. */
  renew(expired: string): Observable<string> {
    return defer(() => {
      const current = this.session.token();
      if (current && current !== expired) return [current];
      const refreshToken = this.session.refreshToken();
      if (!refreshToken) return throwError(() => new Error('Sessão sem token de renovação'));
      this.running ??= this.api.refresh(refreshToken).pipe(
        tap((session) => {
          // Quem saiu durante a troca continua fora.
          if (this.session.refreshToken() === refreshToken) this.session.start(session);
        }),
        map((session) => session.token),
        finalize(() => (this.running = null)),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      return this.running;
    });
  }
}
