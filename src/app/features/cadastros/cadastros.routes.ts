import { Routes } from '@angular/router';
import { CatalogLayout } from './catalog-layout';

export default [
  {
    path: '',
    component: CatalogLayout,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'funcionarios' },
      { path: 'funcionarios', loadComponent: () => import('./employees').then((m) => m.Employees) },
      { path: 'turnos', loadComponent: () => import('./shifts').then((m) => m.Shifts) },
      { path: 'cobertura', loadComponent: () => import('./needs').then((m) => m.Needs) },
      { path: 'estrutura', loadComponent: () => import('./structure').then((m) => m.Structure) },
    ],
  },
] satisfies Routes;
