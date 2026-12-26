import { Component, Injectable, inject, signal } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import { Icon } from './icon';

export interface Toast {
  id: number;
  tone: 'ok' | 'warn' | 'block';
  text: string;
}

@Injectable({ providedIn: 'root' })
export class Toasts {
  private nextId = 0;
  private readonly list = signal<readonly Toast[]>([]);
  readonly items = this.list.asReadonly();

  show(text: string, tone: Toast['tone'] = 'ok'): void {
    const toast = { id: this.nextId++, text, tone };
    this.list.update((items) => [...items.filter((item) => item.text !== text), toast].slice(-3));
    setTimeout(() => this.dismiss(toast.id), tone === 'ok' ? 4500 : 8000);
  }

  dismiss(id: number): void {
    this.list.update((items) => items.filter((item) => item.id !== id));
  }
}

@Component({
  selector: 'tn-toasts',
  imports: [Icon],
  template: `
    @for (toast of toasts.items(); track toast.id) {
      <div class="toast" [attr.data-tone]="toast.tone">
        <tn-icon
          [name]="
            toast.tone === 'ok' ? 'check' : toast.tone === 'warn' ? 'triangle-alert' : 'octagon-x'
          "
        />
        <p>{{ toast.text }}</p>
        <button
          type="button"
          class="btn btn--quiet btn--icon btn--small"
          [attr.aria-label]="i18n.t('common.dismiss')"
          (click)="toasts.dismiss(toast.id)"
        >
          <tn-icon name="x" [size]="16" />
        </button>
      </div>
    }
  `,
  host: { role: 'status', 'aria-live': 'polite' },
  styles: `
    :host {
      position: fixed;
      z-index: 1100;
      right: 1rem;
      bottom: 1rem;
      display: grid;
      gap: 0.5rem;
      width: min(26rem, calc(100vw - 2rem));
      pointer-events: none;
    }
    .toast {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 0.625rem;
      padding: 0.5rem 0.5rem 0.5rem 0.875rem;
      border: 1px solid var(--tone);
      border-radius: var(--radius-lg);
      background: var(--surface);
      pointer-events: auto;
      animation: rise var(--medium) var(--ease);
      --tone: var(--ok);
    }
    .toast[data-tone='warn'] {
      --tone: var(--warn);
    }
    .toast[data-tone='block'] {
      --tone: var(--block);
    }
    tn-icon:first-child {
      color: var(--tone);
    }
  `,
})
export class ToastOutlet {
  protected readonly toasts = inject(Toasts);
  protected readonly i18n = inject(I18n);
}
