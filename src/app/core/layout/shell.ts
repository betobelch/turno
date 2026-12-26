import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { environment } from '../../../environments/environment';
import type { Role } from '../../domain/models';
import { Dialogs } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icon';
import type { IconName } from '../../shared/ui/icons';
import { LoadState } from '../../shared/ui/load-state';
import { Session } from '../auth/session';
import { CatalogStore } from '../catalog.store';
import { LoadingIndicator } from '../http/interceptors';
import { I18n, MessageKey } from '../i18n/i18n';
import { Theme } from '../theme';

interface NavItem {
  path: string;
  label: MessageKey;
  icon: IconName;
  roles: Role[];
}

const NAV: NavItem[] = [
  { path: '/escala', label: 'title.board', icon: 'calendar-days', roles: ['admin', 'manager'] },
  { path: '/minha-escala', label: 'title.mine', icon: 'calendar-days', roles: ['employee'] },
  { path: '/painel', label: 'title.today', icon: 'clock', roles: ['admin', 'manager'] },
  {
    path: '/trocas',
    label: 'title.swaps',
    icon: 'arrow-left-right',
    roles: ['admin', 'manager', 'employee'],
  },
  { path: '/cadastros', label: 'title.catalog', icon: 'users', roles: ['admin'] },
  { path: '/regras', label: 'title.rules', icon: 'sliders-horizontal', roles: ['admin'] },
  {
    path: '/relatorios',
    label: 'title.reports',
    icon: 'chart-column',
    roles: ['admin', 'manager'],
  },
  { path: '/historico', label: 'title.history', icon: 'history', roles: ['admin', 'manager'] },
];

@Component({
  selector: 'tn-shell',
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Icon,
    LoadState,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly session = inject(Session);
  protected readonly theme = inject(Theme);
  protected readonly catalog = inject(CatalogStore);
  protected readonly loading = inject(LoadingIndicator);
  private readonly dialogs = inject(Dialogs);
  private readonly router = inject(Router);

  protected readonly simulated = environment.useMockApi;

  protected readonly navOpen = signal(false);
  protected readonly nav = computed(() => {
    const role = this.session.role();
    return NAV.filter((item) => role && item.roles.includes(role));
  });

  constructor() {
    this.catalog.load();
    inject(DestroyRef).onDestroy(() => this.catalog.clear());
  }

  protected toggleLanguage(): void {
    void this.i18n.use(this.i18n.locale() === 'pt-BR' ? 'en-US' : 'pt-BR');
  }

  protected async openSimulation(): Promise<void> {
    const { SimulationDialog } = await import('./simulation-dialog');
    this.dialogs.open(SimulationDialog);
  }

  protected signOut(): void {
    void this.router.navigateByUrl('/sair');
  }

  protected skip(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }
}
