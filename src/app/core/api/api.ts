import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { ChangeSet } from '../../domain/changes';
import type { Employee, Id, IsoDate, RuleSetting, SwapRequest } from '../../domain/models';
import type { SwapAction } from '../../domain/swaps';
import { API, QUIET } from '../http/interceptors';
import type {
  AuditPage,
  Catalog,
  CollectionName,
  DemoAccount,
  LoginResponse,
  NewSwap,
  ScheduleResponse,
  WeekTransition,
} from './contracts';

/** Cliente tipado da API. É o único lugar que conhece os endereços. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  accounts(): Observable<DemoAccount[]> {
    return this.http.get<DemoAccount[]>(`${API}/auth/accounts`);
  }

  login(accountId: Id): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${API}/auth/login`, { accountId });
  }

  resetDemo(): Observable<null> {
    return this.http.post<null>(`${API}/demo/reset`, {});
  }

  catalog(): Observable<Catalog> {
    return this.http.get<Catalog>(`${API}/catalog`);
  }

  searchEmployees(q: string, sectorId: string): Observable<Employee[]> {
    return this.http.get<Employee[]>(`${API}/employees`, { params: { q, sectorId } });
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
  changeSchedule(change: ChangeSet): Observable<null> {
    return this.http.post<null>(`${API}/schedule/changes`, change, {
      context: new HttpContext().set(QUIET, true),
    });
  }

  publish(body: WeekTransition): Observable<null> {
    return this.http.post<null>(`${API}/schedule/publish`, body);
  }

  close(body: WeekTransition): Observable<null> {
    return this.http.post<null>(`${API}/schedule/close`, body);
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
