import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { ChangeSet } from '../../domain/changes';
import type { Employee, Id, IsoDate, RuleSetting, SwapRequest } from '../../domain/models';
import type { SwapAction } from '../../domain/swaps';
import type { ChangeCheck } from '../../domain/rules/engine';
import { API, BACKGROUND, QUIET } from '../http/interceptors';
import type {
  AuditPage,
  Catalog,
  ChangeResult,
  CollectionName,
  DemoAccount,
  LoginResponse,
  NewSwap,
  ScheduleChange,
  ScheduleResponse,
  WeekTransition,
  WeeksResult,
} from './contracts';

const quiet = () => new HttpContext().set(QUIET, true);

/** Cliente tipado da API. É o único lugar que conhece os endereços. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  accounts(): Observable<DemoAccount[]> {
    return this.http.get<DemoAccount[]>(`${API}/auth/accounts`);
  }

  /** A tela de entrada mostra o próprio erro. */
  login(email: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(
      `${API}/auth/login`,
      { email, password },
      { context: quiet() },
    );
  }

  refresh(refreshToken: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(
      `${API}/auth/refresh`,
      { refreshToken },
      { context: quiet() },
    );
  }

  logout(refreshToken: string): Observable<null> {
    return this.http.post<null>(`${API}/auth/logout`, { refreshToken }, { context: quiet() });
  }

  resetDemo(): Observable<null> {
    return this.http.post<null>(`${API}/demo/reset`, {});
  }

  catalog(): Observable<Catalog> {
    return this.http.get<Catalog>(`${API}/catalog`);
  }

  searchEmployees(q: string, sectorId: string): Observable<Employee[]> {
    return this.http.get<Employee[]>(`${API}/employees`, {
      params: { q, sectorId, size: 200 },
    });
  }

  save<T extends { id: Id }>(name: CollectionName, item: Omit<T, 'id'>, id?: Id): Observable<T> {
    return id
      ? this.http.put<T>(`${API}/${name}/${id}`, item)
      : this.http.post<T>(`${API}/${name}`, item);
  }

  remove(name: CollectionName, id: Id): Observable<null> {
    return this.http.delete<null>(`${API}/${name}/${id}`);
  }

  saveRules(unitId: Id, rules: RuleSetting[]): Observable<RuleSetting[]> {
    return this.http.put<RuleSetting[]>(`${API}/units/${unitId}/rules`, rules);
  }

  schedule(range: { from: IsoDate; to: IsoDate; unitId?: Id }): Observable<ScheduleResponse> {
    return this.http.get<ScheduleResponse>(`${API}/schedule`, { params: { ...range } });
  }

  /** Quem chama cuida do erro: o quadro mantém a edição e oferece nova tentativa. */
  changeSchedule(change: ScheduleChange): Observable<ChangeResult> {
    return this.http.post<ChangeResult>(`${API}/schedule/changes`, change, { context: quiet() });
  }

  /** O parecer do servidor sobre uma mudança, sem gravar. */
  validateChange(change: ChangeSet): Observable<ChangeCheck> {
    return this.http.post<ChangeCheck>(`${API}/schedule/validate`, change, {
      context: quiet().set(BACKGROUND, true),
    });
  }

  publish(body: WeekTransition): Observable<WeeksResult> {
    return this.http.post<WeeksResult>(`${API}/schedule/publish`, body);
  }

  close(body: WeekTransition): Observable<WeeksResult> {
    return this.http.post<WeeksResult>(`${API}/schedule/close`, body);
  }

  swaps(): Observable<SwapRequest[]> {
    return this.http.get<SwapRequest[]>(`${API}/swaps`);
  }

  requestSwap(body: NewSwap): Observable<SwapRequest> {
    return this.http.post<SwapRequest>(`${API}/swaps`, body);
  }

  actOnSwap(id: Id, action: SwapAction): Observable<SwapRequest> {
    return this.http.post<SwapRequest>(`${API}/swaps/${id}/${action}`, {});
  }

  audit(group: string, offset: number, limit: number): Observable<AuditPage> {
    return this.http.get<AuditPage>(`${API}/audit`, { params: { group, offset, limit } });
  }
}
