import {
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpResponse,
} from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, defer, finalize, map, throwError, timer } from 'rxjs';
import { Toasts } from '../../shared/ui/toasts';
import type { ApiErrorBody, ApiErrorCode } from '../api/contracts';
import { Session } from '../auth/session';
import { I18n } from '../i18n/i18n';
import { Simulation } from '../mock/simulation';

export const API = '/api';

/** Quem usa este contexto trata o próprio erro: o aviso global não aparece. */
export const QUIET = new HttpContextToken<boolean>(() => false);

export function errorCode(error: unknown): ApiErrorCode | null {
  return error instanceof HttpErrorResponse
    ? ((error.error as ApiErrorBody | null)?.code ?? null)
    : null;
}

@Injectable({ providedIn: 'root' })
export class LoadingIndicator {
  private readonly pending = signal(0);
  readonly active = computed(() => this.pending() > 0);

  start(): void {
    this.pending.update((n) => n + 1);
  }

  stop(): void {
    this.pending.update((n) => n - 1);
  }
}

export const loadingInterceptor: HttpInterceptorFn = (request, next) => {
  const indicator = inject(LoadingIndicator);
  return defer(() => {
    indicator.start();
    return next(request).pipe(finalize(() => indicator.stop()));
  });
};

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const token = inject(Session).token();
  return next(
    token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request,
  );
};

/** Sessão expirada volta para a entrada. Escrita que falha avisa; leitura mostra o erro na tela. */
export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(Session);
  const router = inject(Router);
  const toasts = inject(Toasts);
  const i18n = inject(I18n);
  return next(request).pipe(
    catchError((error: unknown) => {
      const code = errorCode(error) ?? 'simulated';
      if (code === 'unauthorized') {
        session.clear();
        void router.navigateByUrl('/entrar');
      } else if (request.method !== 'GET' && !request.context.get(QUIET)) {
        toasts.show(i18n.t(`api.${code}`), 'block');
      }
      return throwError(() => error);
    }),
  );
};

/**
 * Responde /api dentro do navegador, com atraso e falhas configuráveis. Para usar um servidor
 * real, basta tirar este interceptor da lista em app.config.ts.
 */
export const mockApiInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(`${API}/`)) return next(request);
  const simulation = inject(Simulation);
  const { latencyMs, errorRate } = simulation.settings();
  // Varia 30% para as respostas não chegarem sempre na mesma ordem.
  const delay = latencyMs * (0.7 + Math.random() * 0.6);
  return timer(delay).pipe(
    map(() => {
      const isAuth = request.url.startsWith(`${API}/auth`) || request.url.startsWith(`${API}/demo`);
      const failed = !isAuth && Math.random() < errorRate;
      const response = failed
        ? { status: 503, body: { code: 'simulated' } satisfies ApiErrorBody }
        : simulation.backend.handle({
            method: request.method,
            path: request.url.slice(API.length),
            query: Object.fromEntries(
              request.params.keys().map((key) => [key, request.params.get(key) ?? '']),
            ),
            body: request.body,
            token: request.headers.get('Authorization')?.replace('Bearer ', '') ?? null,
          });
      if (response.status >= 400) {
        throw new HttpErrorResponse({
          status: response.status,
          error: response.body,
          url: request.url,
        });
      }
      return new HttpResponse({ status: response.status, body: response.body });
    }),
  );
};
