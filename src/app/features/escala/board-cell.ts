import { CdkDrag, CdkDragMove, CdkDragPreview } from '@angular/cdk/drag-drop';
import { Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import type { ChangeCheck } from '../../domain/rules/engine';
import { Icon } from '../../shared/ui/icon';
import { Magnet } from '../../shared/ui/magnet';
import { ViolationText } from '../../shared/violation-text';
import type { CellItem, CellView } from './board.store';
import { DragPreview } from './drag-preview';

/** Uma célula do quadro. Quem decide o que cada gesto faz é o Board. */
@Component({
  // O componente é a própria célula da tabela, para manter os papéis de grade.
  selector: 'td[tn-board-cell]',
  imports: [CdkDrag, CdkDragPreview, DragPreview, Icon, Magnet],
  template: `
    @for (item of cell().items; track item.assignment.id) {
      <div
        class="piece"
        cdkDrag
        [cdkDragDisabled]="cell().locked"
        [cdkDragStartDelay]="{ touch: 220, mouse: 0 }"
        [class.snap]="placedId() === item.assignment.id"
        [class.lifted]="liftedId() === item.assignment.id"
        (cdkDragStarted)="grab.emit(item)"
        (cdkDragMoved)="moved.emit($event)"
        (cdkDragEnded)="dropped.emit()"
      >
        <tn-magnet [shift]="item.shift" [caption]="item.post?.name" [compact]="compact()" />
        <tn-drag-preview
          *cdkDragPreview
          [shift]="item.shift"
          [hint]="hint()"
          [verdict]="verdict()"
        />
      </div>
    }
    @if (severity(); as level) {
      <span class="flag" [attr.data-level]="level">
        <tn-icon
          [name]="level === 'block' ? 'octagon-x' : 'triangle-alert'"
          [size]="compact() ? 12 : 15"
        />
      </span>
    }
  `,
  host: {
    role: 'gridcell',
    '[attr.data-cell]': 'cell().key',
    '[attr.aria-label]': 'label()',
    '[attr.aria-selected]': 'selected()',
    '[tabindex]': 'active() ? 0 : -1',
    '[class.unavailable]': 'cell().unavailable',
    '[class.locked]': 'cell().locked',
    '[class.compact]': 'compact()',
    '[class.selected]': 'selected()',
    '[class.weekend]': 'weekend()',
    '[class.today]': 'today()',
    '[class.issue-block]': 'severity() === "block"',
    '[class.issue-warn]': 'severity() === "warn"',
    '[class.refuses]': 'refuses()',
    '[attr.data-target]': 'targeted() ? verdict() : null',
  },
  styleUrl: './board-cell.scss',
})
export class BoardCell {
  readonly cell = input.required<CellView>();
  readonly personName = input.required<string>();
  readonly compact = input(false);
  readonly active = input(false);
  readonly selected = input(false);
  readonly weekend = input(false);
  readonly today = input(false);
  /** Resultado das regras para o ímã na mão. `undefined` quando não há nenhum. */
  readonly check = input<ChangeCheck | null>();
  readonly targeted = input(false);
  readonly placedId = input<string | null>(null);
  readonly liftedId = input<string | null>(null);
  /** Texto e veredito da célula sob o cursor, mostrados junto do ímã que sai daqui. */
  readonly hint = input('');
  readonly verdict = input<'ok' | 'warn' | 'block' | null>(null);

  readonly grab = output<CellItem>();
  readonly moved = output<CdkDragMove>();
  readonly dropped = output();

  private readonly i18n = inject(I18n);
  private readonly text = inject(ViolationText);

  protected readonly severity = computed(() => {
    const { violations } = this.cell();
    if (!violations.length) return null;
    return violations.some((v) => v.severity === 'block') ? 'block' : 'warn';
  });

  protected readonly refuses = computed(() => {
    const check = this.check();
    return check === null || check?.allowed === false;
  });

  protected readonly label = computed(() => {
    const { t, time, date } = this.i18n;
    const { items, unavailable, violations, locked } = this.cell();
    const shifts = items.map(
      ({ shift, post }) =>
        // Repete o texto visível do ímã, para quem comanda a tela por voz.
        `${shift.name}: ${shift.code} ${time(shift.start)}–${time(shift.end)} ${post?.name ?? ''}`,
    );
    return [
      `${this.personName()}, ${date(this.cell().date, 'full')}`,
      ...(shifts.length ? shifts : [t('board.empty')]),
      ...(unavailable ? [t('board.unavailable')] : []),
      ...(locked ? [t('status.closed')] : []),
      ...violations.map((v) => `${t(`severity.${v.severity}`)}: ${this.text.message(v)}`),
    ].join('. ');
  });
}
