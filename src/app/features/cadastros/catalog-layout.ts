import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { I18n } from '../../core/i18n/i18n';

@Component({
  selector: 'tn-catalog-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="page">
      <h1>{{ t('title.catalog') }}</h1>
      <nav [attr.aria-label]="t('title.catalog')">
        @for (tab of tabs; track tab.path) {
          <a [routerLink]="tab.path" routerLinkActive="active" ariaCurrentWhenActive="page">
            {{ t(tab.label) }}
          </a>
        }
      </nav>
      <router-outlet />
    </div>
  `,
  styles: `
    nav {
      display: flex;
      gap: 1.5rem;
      margin: 0.75rem 0 1.5rem;
      border-bottom: 1px solid var(--line-strong);
      overflow-x: auto;
    }
    a {
      padding: 0.5rem 0;
      border-bottom: 3px solid transparent;
      color: var(--ink-soft);
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
    }
    a:focus-visible {
      outline-offset: -2px;
    }
    .active {
      color: var(--ink);
      border-color: var(--pen);
    }
  `,
})
export class CatalogLayout {
  protected readonly t = inject(I18n).t;
  protected readonly tabs = [
    { path: 'funcionarios', label: 'catalog.employees' },
    { path: 'turnos', label: 'catalog.shifts' },
    { path: 'cobertura', label: 'catalog.needs' },
    { path: 'estrutura', label: 'catalog.structure' },
  ] as const;
}
