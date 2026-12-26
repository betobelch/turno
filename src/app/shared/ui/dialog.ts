import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { Component, Injectable, Type, inject, input } from '@angular/core';
import { Observable, map } from 'rxjs';
import { I18n } from '../../core/i18n/i18n';
import { Icon } from './icon';

/** Moldura dos diálogos: título, botão de fechar, corpo rolável e rodapé de ações. */
@Component({
  selector: 'tn-dialog',
  imports: [Icon],
  template: `
    <header>
      <h2 id="dialog-title">{{ heading() }}</h2>
      <button
        type="button"
        class="btn btn--quiet btn--icon"
        [attr.aria-label]="i18n.t('common.close')"
        (click)="ref.close()"
      >
        <tn-icon name="x" />
      </button>
    </header>
    <div class="body"><ng-content /></div>
    <footer><ng-content select="[actions]" /></footer>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      width: min(var(--dialog-width, 34rem), calc(100vw - 1.5rem));
      max-height: calc(100dvh - 2rem);
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--radius-lg);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.75rem 0.75rem 0.75rem 1.25rem;
      border-bottom: 1px solid var(--line);
    }
    .body {
      overflow: auto;
      padding: 1.25rem;
    }
    footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.5rem;
      padding: 0.75rem 1.25rem;
      border-top: 1px solid var(--line);

      &:empty {
        display: none;
      }
    }
  `,
})
export class DialogFrame {
  readonly heading = input.required<string>();
  protected readonly ref = inject(DialogRef);
  protected readonly i18n = inject(I18n);
}

export interface ConfirmData {
  title: string;
  message: string;
  confirm: string;
  danger?: boolean;
}

@Component({
  selector: 'tn-confirm',
  imports: [DialogFrame],
  template: `
    <tn-dialog [heading]="data.title" style="--dialog-width: 27rem">
      <p>{{ data.message }}</p>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close(false)">
          {{ i18n.t('common.cancel') }}
        </button>
        <button
          type="button"
          class="btn"
          [class.btn--danger]="data.danger"
          [class.btn--primary]="!data.danger"
          (click)="ref.close(true)"
        >
          {{ data.confirm }}
        </button>
      </ng-container>
    </tn-dialog>
  `,
})
export class Confirm {
  protected readonly data = inject<ConfirmData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly i18n = inject(I18n);
}

@Injectable({ providedIn: 'root' })
export class Dialogs {
  private readonly dialog = inject(Dialog);

  open<R, D = unknown>(component: Type<unknown>, data?: D): Observable<R | undefined> {
    return this.dialog.open<R, D>(component, {
      data: data ?? null,
      ariaLabelledBy: 'dialog-title',
      backdropClass: 'cdk-overlay-dark-backdrop',
      panelClass: 'dialog-panel',
      autoFocus: 'first-tabbable',
    }).closed;
  }

  confirm(data: ConfirmData): Observable<boolean> {
    return this.open<boolean, ConfirmData>(Confirm, data).pipe(map(Boolean));
  }
}
