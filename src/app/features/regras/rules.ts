import { Component, computed, effect, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import { RULE_IDS, type RuleId, type Severity } from '../../domain/models';
import { Field, FieldInput } from '../../shared/ui/field';
import { Icon } from '../../shared/ui/icon';
import { Toasts } from '../../shared/ui/toasts';

type RuleGroup = FormGroup<{
  enabled: FormControl<boolean>;
  severity: FormControl<Severity>;
  value: FormControl<number | null>;
}>;

const LIMITS: Partial<Record<RuleId, { unit: 'rules.hours' | 'rules.days'; max: number }>> = {
  minRest: { unit: 'rules.hours', max: 48 },
  weeklyRest: { unit: 'rules.hours', max: 96 },
  maxWeeklyHours: { unit: 'rules.hours', max: 168 },
  maxConsecutiveDays: { unit: 'rules.days', max: 31 },
};

@Component({
  selector: 'tn-rules',
  imports: [Field, FieldInput, Icon, ReactiveFormsModule],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>{{ t('title.rules') }}</h1>
          <p>{{ t('rules.intro') }}</p>
        </div>
        <div class="unit">
          <label for="unidade">{{ t('rules.unit') }}</label>
          <select
            id="unidade"
            class="input"
            [value]="unitId()"
            (change)="unitId.set($any($event.target).value)"
          >
            @for (unit of catalog.units(); track unit.id) {
              <option [value]="unit.id">{{ unit.name }}</option>
            }
          </select>
        </div>
      </div>

      <p class="notice">
        <tn-icon name="triangle-alert" />
        <span>{{ t('rules.legal') }}</span>
      </p>

      <form [formGroup]="form" (ngSubmit)="save()">
        <ul class="panel">
          @for (rule of ruleIds; track rule) {
            <li [formGroupName]="rule" [class.off]="!form.controls[rule].value.enabled">
              <label class="check switch">
                <input type="checkbox" formControlName="enabled" />
                <span>
                  <strong>{{ names()[rule].name }}</strong>
                  <span class="soft">{{ names()[rule].description }}</span>
                </span>
              </label>
              @if (limits[rule]; as limit) {
                <tn-field [label]="t(limit.unit)" [control]="form.controls[rule].controls.value">
                  <input tnInput type="number" min="1" [max]="limit.max" formControlName="value" />
                </tn-field>
              } @else {
                <span></span>
              }
              <tn-field [label]="t('rules.severity')">
                <select tnInput formControlName="severity">
                  <option value="block">{{ t('severity.block') }}</option>
                  <option value="warn">{{ t('severity.warn') }}</option>
                </select>
              </tn-field>
            </li>
          }
        </ul>
        <button type="submit" class="btn btn--primary" [disabled]="saving()">
          {{ t('common.save') }}
        </button>
      </form>
    </div>
  `,
  styles: `
    .unit {
      min-width: 13rem;
    }
    .unit label {
      display: block;
      margin-bottom: 0.25rem;
      font-weight: 600;
      font-size: 0.9375rem;
    }
    .notice {
      display: flex;
      gap: 0.625rem;
      margin-bottom: 1rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--warn);
      border-radius: var(--radius-lg);
      background: var(--warn-soft);
    }
    .notice tn-icon {
      margin-top: 0.1875rem;
      color: var(--warn);
    }
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 7rem 9.5rem;
      align-items: center;
      gap: 0.75rem 1.25rem;
      padding: 0.875rem 1rem;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border: 0;
    }
    .switch {
      align-items: start;
      gap: 0.75rem;
    }
    .switch input {
      margin-top: 0.25rem;
    }
    .switch span span {
      display: block;
    }
    .off strong {
      color: var(--ink-soft);
    }
    form > .btn {
      margin-top: 1rem;
    }
    @media (max-width: 44rem) {
      li {
        grid-template-columns: 1fr 1fr;
      }
      .switch {
        grid-column: 1 / -1;
      }
      li > span:empty {
        display: none;
      }
    }
  `,
})
export class Rules {
  protected readonly t = inject(I18n).t;
  protected readonly catalog = inject(CatalogStore);
  private readonly toasts = inject(Toasts);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly ruleIds = RULE_IDS;
  protected readonly limits = LIMITS;

  protected readonly names = computed(
    () =>
      Object.fromEntries(
        RULE_IDS.map((rule) => [
          rule,
          { name: this.t(`rule.${rule}.name`), description: this.t(`rule.${rule}.description`) },
        ]),
      ) as Record<RuleId, { name: string; description: string }>,
  );

  protected readonly unitId = signal(this.catalog.units()[0]?.id ?? '');
  protected readonly saving = signal(false);
  private readonly settings = computed(
    () =>
      new Map(
        this.catalog
          .rules()
          .filter((r) => r.unitId === this.unitId())
          .map((r) => [r.rule, r]),
      ),
  );

  protected readonly form = this.fb.group(
    Object.fromEntries(RULE_IDS.map((rule) => [rule, this.ruleGroup(rule)])) as Record<
      RuleId,
      RuleGroup
    >,
  );

  constructor() {
    effect(() => {
      for (const [rule, setting] of this.settings()) {
        const { enabled, severity, value } = setting;
        this.form.controls[rule].reset({ enabled, severity, value });
      }
    });
  }

  private ruleGroup(rule: RuleId): RuleGroup {
    const limit = LIMITS[rule];
    return this.fb.group({
      enabled: this.fb.control(true),
      severity: this.fb.control<Severity>('block'),
      value: this.fb.control<number | null>(
        null,
        limit ? [Validators.required, Validators.min(1), Validators.max(limit.max)] : [],
      ),
    });
  }

  protected save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const unitId = this.unitId();
    const values = this.form.getRawValue();
    this.saving.set(true);
    this.catalog
      .saveRules(
        unitId,
        RULE_IDS.map((rule) => ({ rule, unitId, ...values[rule] })),
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toasts.show(this.t('common.saved'));
        },
        error: () => this.saving.set(false),
      });
  }
}
