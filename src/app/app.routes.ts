import { Routes } from '@angular/router';
import { allow, signOut, signedIn, signedOut } from './core/auth/guards';

export const routes: Routes = [
  {
    path: 'entrar',
    title: 'title.login',
    canActivate: [signedOut],
    loadComponent: () => import('./features/entrar/login').then((m) => m.Login),
  },
  { path: 'sair', canActivate: [signOut], children: [] },
  {
    path: '',
    canActivate: [signedIn],
    loadComponent: () => import('./core/layout/shell').then((m) => m.Shell),
    children: [
      {
        path: 'escala',
        title: 'title.board',
        canActivate: [allow('admin', 'manager')],
        loadChildren: () => import('./features/escala/escala.routes'),
      },
      {
        path: 'painel',
        title: 'title.today',
        canActivate: [allow('admin', 'manager')],
        loadComponent: () => import('./features/painel/day-panel').then((m) => m.DayPanel),
      },
      {
        path: 'minha-escala',
        title: 'title.mine',
        canActivate: [allow('employee')],
        loadComponent: () => import('./features/trocas/my-schedule').then((m) => m.MySchedule),
      },
      {
        path: 'trocas',
        title: 'title.swaps',
        loadComponent: () => import('./features/trocas/swaps').then((m) => m.Swaps),
      },
      {
        path: 'cadastros',
        title: 'title.catalog',
        canActivate: [allow('admin')],
        loadChildren: () => import('./features/cadastros/cadastros.routes'),
      },
      {
        path: 'regras',
        title: 'title.rules',
        canActivate: [allow('admin')],
        loadComponent: () => import('./features/regras/rules').then((m) => m.Rules),
      },
      {
        path: 'relatorios',
        title: 'title.reports',
        canActivate: [allow('admin', 'manager')],
        loadComponent: () => import('./features/relatorios/reports').then((m) => m.Reports),
      },
      {
        path: 'relatorios/quadro',
        title: 'title.print',
        canActivate: [allow('admin', 'manager')],
        loadComponent: () => import('./features/relatorios/print-board').then((m) => m.PrintBoard),
      },
      {
        path: 'historico',
        title: 'title.history',
        canActivate: [allow('admin', 'manager')],
        loadComponent: () => import('./features/historico/history').then((m) => m.History),
      },
      { path: '**', redirectTo: 'escala' },
    ],
  },
];
