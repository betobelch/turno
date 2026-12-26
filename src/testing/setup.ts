import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  Router,
  RouterOutlet,
  Routes,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { render } from '@testing-library/angular';
import { firstValueFrom } from 'rxjs';
import { Api } from '../app/core/api/api';
import { Session } from '../app/core/auth/session';
import { CatalogStore } from '../app/core/catalog.store';
import { Clock } from '../app/core/clock';
import { interceptors } from '../app/core/http/interceptors';
import { DEMO_PASSWORD } from '../app/core/mock/demo';
import { Simulation } from '../app/core/mock/simulation';
import { wallClock } from '../app/domain/time';

/** Terça-feira, 29/12/2026, 10h. O rascunho com conflitos é a semana de 11/01/2027. */
export const NOW = new Date(2026, 11, 29, 10, 0);
export const DRAFT = '2027-01-11';

const fixedClock = {
  now: () => NOW,
  wall: () => wallClock(NOW),
  today: () => wallClock(NOW).date,
};

export const providers = (routes: Routes = []) => [
  provideRouter(routes, withComponentInputBinding()),
  provideHttpClient(withInterceptors(interceptors)),
  { provide: Clock, useValue: fixedClock },
];

/** Entra com uma conta de demonstração e carrega os cadastros, sem atraso nem falhas. */
export async function signIn(account: string): Promise<void> {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.inject(Simulation).configure({ latencyMs: 0, errorRate: 0 });
  const api = TestBed.inject(Api);
  const found = (await firstValueFrom(api.accounts())).find((a) => a.id === account);
  TestBed.inject(Session).start(await firstValueFrom(api.login(found?.email ?? '', DEMO_PASSWORD)));
  const catalog = TestBed.inject(CatalogStore);
  catalog.load();
  await vi.waitFor(() => expect(catalog.ready()).toBe(true));
}

/** Abre uma tela de verdade, com a API simulada inteira por trás. */
export async function openPage(component: Type<unknown>, account: string, url = '/tela') {
  const view = await render('<router-outlet />', {
    imports: [RouterOutlet],
    providers: providers([
      { path: '', pathMatch: 'full', children: [] },
      { path: '**', component },
    ]),
  });
  await signIn(account);
  await TestBed.inject(Router).navigateByUrl(url);
  return view;
}
