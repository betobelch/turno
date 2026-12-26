import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DialogFrame } from '../../shared/ui/dialog';
import { Field, FieldInput } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';
import { Api } from '../api/api';
import { I18n } from '../i18n/i18n';
import { Simulation } from '../mock/simulation';

@Component({
  selector: 'tn-simulation-dialog',
  imports: [DialogFrame, Field, FieldInput, Icon, ReactiveFormsModule],
  template: `
    <tn-dialog [heading]="t('sim.heading')">
      <form id="simulacao" class="form-grid" [formGroup]="form" (ngSubmit)="save()">
        <p class="form-wide soft">{{ t('sim.intro') }}</p>
        <tn-field [label]="t('sim.latency')" [control]="form.controls.latencyMs">
          <input tnInput type="number" min="0" max="5000" step="50" formControlName="latencyMs" />
        </tn-field>
        <tn-field [label]="t('sim.errors')" [control]="form.controls.errorPercent">
          <input tnInput type="number" min="0" max="90" step="5" formControlName="errorPercent" />
        </tn-field>
        <div class="form-wide reset">
          <button type="button" class="btn btn--danger" (click)="reset()">
            <tn-icon name="rotate-ccw" />{{ t('sim.reset') }}
          </button>
          <p class="soft">{{ t('sim.resetHint') }}</p>
        </div>
      </form>
      <ng-container actions>
        <button type="button" class="btn" (click)="ref.close()">{{ t('common.cancel') }}</button>
        <button type="submit" form="simulacao" class="btn btn--primary">
          {{ t('common.save') }}
        </button>
      </ng-container>
    </tn-dialog>
  `,
  styles: `
    .reset {
      display: grid;
      justify-items: start;
      gap: 0.5rem;
      padding-top: 1rem;
      border-top: 1px solid var(--line);
      font-size: 0.9375rem;
    }
  `,
})
export class SimulationDialog {
  protected readonly t = inject(I18n).t;
  protected readonly ref = inject(DialogRef);
  private readonly simulation = inject(Simulation);
  private readonly api = inject(Api);

  protected readonly form = inject(NonNullableFormBuilder).group({
    latencyMs: [
      this.simulation.settings().latencyMs,
      [Validators.required, Validators.min(0), Validators.max(5000)],
    ],
    errorPercent: [
      Math.round(this.simulation.settings().errorRate * 100),
      [Validators.required, Validators.min(0), Validators.max(90)],
    ],
  });

  protected save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const { latencyMs, errorPercent } = this.form.getRawValue();
    this.simulation.configure({ latencyMs, errorRate: errorPercent / 100 });
    this.ref.close();
  }

  protected reset(): void {
    // Recarregar garante que nenhuma tela fique com dados antigos.
    this.api.resetDemo().subscribe(() => location.reload());
  }
}
