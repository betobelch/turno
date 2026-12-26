import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import type { ShiftTemplate } from '../../domain/models';

/** O ímã de turno: sigla grande, horário em mono e a faixa lateral na cor do turno. */
@Component({
  selector: 'tn-magnet',
  template: `
    <span class="code">{{ shift().code }}</span>
    @if (!compact()) {
      &ngsp;<span class="time mono">{{ time() }}</span
      >&ngsp;
      <span class="caption">{{ caption() ?? shift().name }}</span>
    }
  `,
  host: {
    '[class.compact]': 'compact()',
    '[style.--fill]': '"var(--" + shift().color + ")"',
    '[style.--edge]': '"var(--" + shift().color + "-edge)"',
  },
  styles: `
    :host {
      display: grid;
      grid-template-columns: auto 1fr;
      align-items: center;
      column-gap: 0.4375rem;
      min-height: 2.75rem;
      padding: 0.1875rem 0.4375rem 0.1875rem 0.625rem;
      border-radius: var(--radius);
      background: linear-gradient(var(--edge), var(--edge)) left / 5px 100% no-repeat var(--fill);
      color: var(--magnet-ink);
      text-align: left;
      user-select: none;
    }
    .code {
      grid-row: span 2;
      font: 800 1.25rem/1 var(--font-title);
    }
    .time {
      font-size: 0.75rem;
      line-height: 1.25;
      white-space: nowrap;
    }
    .caption {
      grid-column: 2;
      font-size: 0.75rem;
      line-height: 1.25;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    :host(.compact) {
      display: flex;
      justify-content: center;
      min-height: 1.75rem;
      padding: 0 0.125rem 0 0.3125rem;
      background-size: 4px 100%;
    }
    .compact .code,
    :host(.compact) .code {
      font-size: 0.875rem;
    }
  `,
})
export class Magnet {
  readonly shift = input.required<ShiftTemplate>();
  /** Sem legenda, mostra o nome do turno. */
  readonly caption = input<string>();
  readonly compact = input(false);

  private readonly i18n = inject(I18n);
  protected readonly time = computed(
    () => `${this.i18n.time(this.shift().start)}–${this.i18n.time(this.shift().end)}`,
  );
}
