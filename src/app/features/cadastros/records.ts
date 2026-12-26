import { DialogRef } from '@angular/cdk/dialog';
import { Injectable, inject } from '@angular/core';
import type { FormGroup } from '@angular/forms';
import { filter, switchMap } from 'rxjs';
import type { Catalog, CollectionName } from '../../core/api/contracts';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import type { Id } from '../../domain/models';
import { Dialogs } from '../../shared/ui/dialog';
import { Toasts } from '../../shared/ui/toasts';

/** Gravação e exclusão iguais em todos os cadastros. */
@Injectable({ providedIn: 'root' })
export class Records {
  private readonly catalog = inject(CatalogStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly i18n = inject(I18n);

  /** Se a API falhar, o diálogo continua aberto com o que a pessoa digitou. */
  submit<K extends CollectionName>(
    form: FormGroup,
    ref: DialogRef,
    name: K,
    item: () => Omit<Catalog[K][number], 'id'>,
    id?: Id,
  ): void {
    form.markAllAsTouched();
    if (form.invalid || form.disabled) return;
    const value = item();
    form.disable({ emitEvent: false });
    this.catalog.save(name, value, id).subscribe({
      next: () => {
        this.toasts.show(this.i18n.t('common.saved'));
        ref.close(true);
      },
      error: () => form.enable({ emitEvent: false }),
    });
  }

  remove(name: CollectionName, id: Id, label: string): void {
    this.dialogs
      .confirm({
        title: this.i18n.t('catalog.deleteTitle', { name: label }),
        message: this.i18n.t('catalog.deleteMessage'),
        confirm: this.i18n.t('common.delete'),
        danger: true,
      })
      .pipe(
        filter(Boolean),
        switchMap(() => this.catalog.remove(name, id)),
      )
      .subscribe({
        next: () => this.toasts.show(this.i18n.t('catalog.deleted', { name: label })),
        // O interceptor já avisou o motivo.
        error: () => undefined,
      });
  }
}
