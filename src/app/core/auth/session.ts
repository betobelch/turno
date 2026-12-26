import { Injectable, computed, signal } from '@angular/core';
import type { Role, SessionUser } from '../../domain/models';
import type { LoginResponse } from '../api/contracts';

const KEY = 'turno:sessao:v2';

/** Fica no sessionStorage: cada aba pode entrar com um perfil diferente. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly state = signal<LoginResponse | null>(read());

  readonly user = computed<SessionUser | null>(() => this.state()?.user ?? null, {
    // Renovar os tokens não é trocar de pessoa.
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  readonly token = computed(() => this.state()?.token ?? null);
  readonly refreshToken = computed(() => this.state()?.refreshToken ?? null);
  readonly role = computed<Role | null>(() => this.user()?.role ?? null);
  readonly home = computed(() => (this.role() === 'employee' ? '/minha-escala' : '/escala'));

  start(session: LoginResponse): void {
    this.state.set(session);
    sessionStorage.setItem(KEY, JSON.stringify(session));
  }

  clear(): void {
    this.state.set(null);
    sessionStorage.removeItem(KEY);
  }
}

function read(): LoginResponse | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as LoginResponse | null;
  } catch {
    return null;
  }
}
