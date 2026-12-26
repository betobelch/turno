import { Component, input } from '@angular/core';
import type { ShiftTemplate } from '../../domain/models';
import { Icon } from '../../shared/ui/icon';
import { Magnet } from '../../shared/ui/magnet';

/** O ímã descolado do quadro, com o motivo quando ele não pode ser solto ali. */
@Component({
  selector: 'tn-drag-preview',
  imports: [Icon, Magnet],
  template: `
    <tn-magnet [shift]="shift()" />
    @if (hint() && verdict() !== 'ok') {
      <p [attr.data-verdict]="verdict()">
        <tn-icon [name]="verdict() === 'block' ? 'octagon-x' : 'triangle-alert'" [size]="15" />
        {{ hint() }}
      </p>
    }
  `,
  host: { '[class.refused]': 'verdict() !== "ok" && verdict() !== "warn"' },
  styles: `
    :host {
      display: grid;
      justify-items: start;
      gap: 0.375rem;
      width: 17rem;
    }
    tn-magnet {
      width: 7.5rem;
      box-shadow: var(--lift);
      transform: rotate(-1.5deg) scale(1.03);
    }
    p {
      display: flex;
      gap: 0.375rem;
      padding: 0.3125rem 0.5rem;
      border: 1px solid var(--tone);
      border-radius: var(--radius);
      background: var(--surface);
      font-size: 0.875rem;
      line-height: 1.35;
      --tone: var(--warn);
    }
    p[data-verdict='block'] {
      --tone: var(--block);
    }
    p tn-icon {
      margin-top: 0.125rem;
      color: var(--tone);
    }
    /* Só o ímã recusado volta voando para o lugar de origem. */
    :host(.refused.cdk-drag-animating) {
      transition: transform 200ms var(--ease);
    }
  `,
})
export class DragPreview {
  readonly shift = input.required<ShiftTemplate>();
  readonly hint = input('');
  readonly verdict = input<'ok' | 'warn' | 'block' | null>(null);
}
