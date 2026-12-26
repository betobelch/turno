import { Component, inject, input, output } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import { Icon } from './icon';

/** Estados de carregamento e falha das telas, com nova tentativa. */
@Component({
  selector: 'tn-load-state',
  imports: [Icon],
  template: `
    @if (failed()) {
      <div class="box" role="alert">
        <tn-icon name="wifi-off" [size]="22" />
        <p>
          <strong>{{ i18n.t('load.failed') }}</strong><br />{{ i18n.t('load.failedHint') }}
        </p>
        <button type="button" class="btn" (click)="retry.emit()">
          <tn-icon name="rotate-ccw" />{{ i18n.t('common.retry') }}
        </button>
      </div>
    } @else {
      <div class="box" role="status">
        <tn-icon class="spin" name="loader-circle" [size]="22" />
        <p>{{ i18n.t('load.loading') }}</p>
      </div>
    }
  `,
  styles: `
    .box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 0.75rem 1rem;
      min-height: 14rem;
      padding: 1.5rem;
      color: var(--ink-soft);
    }
    strong {
      color: var(--ink);
    }
    .spin {
      animation: spin 900ms linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(1turn);
      }
    }
  `,
})
export class LoadState {
  readonly failed = input(false);
  readonly retry = output();
  protected readonly i18n = inject(I18n);
}
