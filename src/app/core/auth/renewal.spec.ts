import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { LoginResponse } from '../api/contracts';
import { API, authInterceptor, errorInterceptor } from '../http/interceptors';
import { Session } from './session';

const session = (n: number): LoginResponse => ({
  token: `acesso-${n}`,
  refreshToken: `renovacao-${n}`,
  expiresIn: 900,
  user: { id: 'u', name: 'U', role: 'admin', sectorId: null, sectorIds: [], employeeId: null },
});
const EXPIRED = { status: 401, statusText: 'Unauthorized' };

function setup() {
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  TestBed.inject(Session).start(session(1));
  const http = TestBed.inject(HttpTestingController);
  const received: unknown[] = [];
  const get = (path: string) =>
    TestBed.inject(HttpClient)
      .get(`${API}${path}`)
      .subscribe({ next: (r) => received.push(r), error: () => received.push('erro') });
  return { http, get, received, session: TestBed.inject(Session) };
}

const bearer = (request: { request: { headers: { get(name: string): string | null } } }) =>
  request.request.headers.get('Authorization');

describe('token vencido', () => {
  it('renova uma vez só para as requisições que venceram juntas e as repete', () => {
    const { http, get, received, session: current } = setup();
    get('/catalog');
    get('/swaps');
    for (const path of ['/catalog', '/swaps']) {
      http.expectOne(`${API}${path}`).flush({ code: 'unauthorized' }, EXPIRED);
    }
    const renewal = http.expectOne(`${API}/auth/refresh`);
    expect(renewal.request.body).toEqual({ refreshToken: 'renovacao-1' });
    expect(bearer(renewal)).toBeNull();
    renewal.flush(session(2));

    for (const path of ['/catalog', '/swaps']) {
      const again = http.expectOne(`${API}${path}`);
      expect(bearer(again)).toBe('Bearer acesso-2');
      again.flush(path);
    }
    expect(received).toEqual(['/catalog', '/swaps']);
    expect(current.refreshToken()).toBe('renovacao-2');
    http.verify();
  });

  it('encerra a sessão quando a renovação é recusada', () => {
    const { http, get, received, session: current } = setup();
    get('/catalog');
    http.expectOne(`${API}/catalog`).flush({ code: 'unauthorized' }, EXPIRED);
    http.expectOne(`${API}/auth/refresh`).flush({ code: 'unauthorized' }, EXPIRED);
    expect(received).toEqual(['erro']);
    expect(current.user()).toBeNull();
    http.verify();
  });

  it('mantém a sessão quando a renovação falha por causa da rede', () => {
    const { http, get, session: current } = setup();
    get('/catalog');
    http.expectOne(`${API}/catalog`).flush({ code: 'unauthorized' }, EXPIRED);
    http.expectOne(`${API}/auth/refresh`).error(new ProgressEvent('error'));
    expect(current.user()?.id).toBe('u');
    http.verify();
  });
});
