import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Role } from '../../domain/models';
import { Api } from '../api/api';
import { Session } from './session';

export const signedIn: CanActivateFn = () =>
  inject(Session).user() ? true : inject(Router).parseUrl('/entrar');

export const signedOut: CanActivateFn = () => {
  const session = inject(Session);
  return session.user() ? inject(Router).parseUrl(session.home()) : true;
};

/** Uma rota, para que o quadro possa pedir confirmação antes de sair com algo não salvo. */
export const signOut: CanActivateFn = () => {
  const session = inject(Session);
  const refreshToken = session.refreshToken();
  // Sair não espera a rede: se o aviso não chegar, o token vence sozinho.
  if (refreshToken)
    inject(Api)
      .logout(refreshToken)
      .subscribe({ error: () => undefined });
  session.clear();
  return inject(Router).parseUrl('/entrar');
};

/** Perfil sem acesso volta para a própria tela inicial. */
export function allow(...roles: Role[]): CanActivateFn {
  return () => {
    const session = inject(Session);
    const role = session.role();
    return role && roles.includes(role) ? true : inject(Router).parseUrl(session.home());
  };
}
