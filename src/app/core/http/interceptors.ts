import {
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpResponse,
} from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, defer, finalize, map, switchMap, throwError, timer } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Toasts } from '../../shared/ui/toasts';
import type { ApiErrorBody, ApiErrorCode } from '../api/contracts';
import { Renewal } from '../auth/renewal';
import { Session } from '../auth/session';
import { I18n } from '../i18n/i18n';
import { Simulation } from '../mock/simulation';

export const API = environment.apiUrl;

/** Quem usa este contexto trata o próprio erro: o aviso global não aparece. */
export const QUIET = new HttpContextToken<boolean>(() => false);

/** Consulta de apoio: não acende o indicador de carregamento. */
export const BACKGROUND = new HttpContextToken<boolean>(() => false);

export function errorCode(error: unknown): ApiErrorCode | null {
  return error instanceof HttpErrorResponse
    ? ((error.error as ApiErrorBody | null)?.code ?? null)
    : null;
}

/** O motivo para mostrar. O servidor real explica em português, com nomes e datas. */
export function errorText(i18n: I18n, error: unknown): string {
  const body = error instanceof HttpErrorResponse ? (error.error as ApiErrorBody | null) : null;
  if (body?.detail && i18n.locale() === 'pt-BR') return body.detail;
  return i18n.t(`api.${errorCode(error) ?? 'simulated'}`);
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
  if (request.context.get(BACKGROUND)) return next(request);
  const indicator = inject(LoadingIndicator);
  return defer(() => {
    indicator.start();
    return next(request).pipe(finalize(() => indicator.stop()));
  });
};

/** Entrar, renovar e sair não levam token nem disparam renovação. */
const withoutToken = (url: string) =>
  !url.startsWith(`${API}/`) || /\/auth\/(accounts|login|refresh|logout)$/.test(url);

/** Leva o token e, quando ele vence, renova e repete a requisição uma vez. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const token = inject(Session).token();
  if (!token || withoutToken(request.url)) return next(request);
  const renewal = inject(Renewal);
  const send = (value: string) =>
    next(request.clone({ setHeaders: { Authorization: `Bearer ${value}` } }));
  return send(token).pipe(
    catchError((error: unknown) =>
      errorCode(error) === 'unauthorized'
        ? renewal.renew(token).pipe(switchMap(send))
        : throwError(() => error),
    ),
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
        toasts.show(errorText(i18n, error), 'block');
      }
      return throwError(() => error);
    }),
  );
};

/**
 * Responde a API dentro do navegador, com atraso e falhas configuráveis. Só entra na lista
 * quando environment.useMockApi está ligado.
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

/** Na ordem em que a requisição passa. O simulador, quando ligado, responde no lugar da rede. */
export const interceptors: HttpInterceptorFn[] = [
  loadingInterceptor,
  errorInterceptor,
  authInterceptor,
  ...(environment.useMockApi ? [mockApiInterceptor] : []),
];
