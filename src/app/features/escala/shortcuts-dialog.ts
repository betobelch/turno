import { Component, inject } from '@angular/core';
import { I18n, type MessageKey } from '../../core/i18n/i18n';
import { DialogFrame } from '../../shared/ui/dialog';

const SHORTCUTS: [keys: string[], label: MessageKey][] = [
  [['↑', '↓', '←', '→'], 'keys.arrows'],
  [['Enter'], 'keys.enter'],
  [['Espaço'], 'keys.space'],
  [['C'], 'keys.copy'],
  [['Esc'], 'keys.escape'],
  [['Delete'], 'keys.delete'],
  [['Shift', '↑↓←→'], 'keys.range'],
  [['Ctrl', 'Espaço'], 'keys.toggle'],
  [['Ctrl', 'Z'], 'keys.undo'],
  [['Ctrl', 'Y'], 'keys.redo'],
];

@Component({
  selector: 'tn-shortcuts-dialog',
  imports: [DialogFrame],
  template: `
    <tn-dialog [heading]="t('keys.title')">
      <p>{{ t('keys.intro') }}</p>
      <dl>
        @for (item of shortcuts; track item[1]) {
          <dt>
            @for (key of item[0]; track key) {
              <kbd>{{ key === 'Espaço' ? t('keys.spaceName') : key }}</kbd>
            }
          </dt>
          <dd>{{ t(item[1]) }}</dd>
        }
      </dl>
      <p class="soft">{{ t('keys.mouse') }}</p>
    </tn-dialog>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.5rem 1.25rem;
      margin: 1rem 0;
    }
    dt {
      display: flex;
      gap: 0.25rem;
    }
    kbd {
      padding: 0.0625rem 0.4375rem;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius);
      font: 0.875rem/1.5 var(--font-mono);
    }
  `,
})
export class ShortcutsDialog {
  protected readonly t = inject(I18n).t;
  protected readonly shortcuts = SHORTCUTS;
}
