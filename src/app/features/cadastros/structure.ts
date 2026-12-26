import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { CatalogStore } from '../../core/catalog.store';
import { I18n } from '../../core/i18n/i18n';
import { Dialogs } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icon';
import type { CollectionName } from '../../core/api/contracts';
import { PlaceForm, type PlaceFormData } from './place-form';
import { Records } from './records';

/** Unidades, setores e postos em árvore, mais a lista de habilidades. */
@Component({
  selector: 'tn-structure',
  imports: [Icon, NgTemplateOutlet],
  template: `
    <ng-template #actions let-kind="kind" let-item="item">
      <span class="buttons">
        <button
          type="button"
          class="btn btn--quiet btn--icon btn--small"
          [attr.aria-label]="t('catalog.editItem', { name: item.name })"
          (click)="open({ kind, item })"
        >
          <tn-icon name="pencil" [size]="16" />
        </button>
        <button
          type="button"
          class="btn btn--quiet btn--icon btn--small"
          [attr.aria-label]="t('catalog.deleteItem', { name: item.name })"
          (click)="remove(kind, item)"
        >
          <tn-icon name="trash-2" [size]="16" />
        </button>
      </span>
    </ng-template>

    <div class="page-head">
      <p>{{ t('structure.intro') }}</p>
      <button type="button" class="btn btn--primary" (click)="open({ kind: 'units' })">
        <tn-icon name="plus" />{{ t('structure.newUnit') }}
      </button>
    </div>

    @for (node of tree(); track node.unit.id) {
      <section class="panel">
        <header>
          <div>
            <h2>{{ node.unit.name }}</h2>
            <p class="soft">{{ i18n.of('kind', node.unit.kind) }}, {{ node.unit.city }}</p>
          </div>
          <span class="buttons">
            <button
              type="button"
              class="btn btn--small"
              (click)="open({ kind: 'sectors', parentId: node.unit.id })"
            >
              <tn-icon name="plus" [size]="16" />{{ t('structure.newSector') }}
            </button>
            <ng-container
              [ngTemplateOutlet]="actions"
              [ngTemplateOutletContext]="{ kind: 'units', item: node.unit }"
            />
          </span>
        </header>
        @for (branch of node.sectors; track branch.sector.id) {
          <div class="sector">
            <div class="line">
              <h3>{{ branch.sector.name }}</h3>
              <span class="buttons">
                <button
                  type="button"
                  class="btn btn--small"
                  (click)="open({ kind: 'posts', parentId: branch.sector.id })"
                >
                  <tn-icon name="plus" [size]="16" />{{ t('structure.newPost') }}
                </button>
                <ng-container
                  [ngTemplateOutlet]="actions"
                  [ngTemplateOutletContext]="{ kind: 'sectors', item: branch.sector }"
                />
              </span>
            </div>
            <ul>
              @for (post of branch.posts; track post.id) {
                <li class="line">
                  <span>
                    {{ post.name }}
                    @if (post.skills) {
                      <span class="soft">{{ t('needs.with', { skills: post.skills }) }}</span>
                    }
                  </span>
                  <ng-container
                    [ngTemplateOutlet]="actions"
                    [ngTemplateOutletContext]="{ kind: 'posts', item: post }"
                  />
                </li>
              } @empty {
                <li class="soft">{{ t('structure.noPosts') }}</li>
              }
            </ul>
          </div>
        }
      </section>
    }

    <section class="panel">
      <header>
        <h2>{{ t('employees.skills') }}</h2>
        <button type="button" class="btn btn--small" (click)="open({ kind: 'skills' })">
          <tn-icon name="plus" [size]="16" />{{ t('structure.newSkill') }}
        </button>
      </header>
      <ul class="skills">
        @for (skill of catalog.skills(); track skill.id) {
          <li class="line">
            {{ skill.name }}
            <ng-container
              [ngTemplateOutlet]="actions"
              [ngTemplateOutletContext]="{ kind: 'skills', item: skill }"
            />
          </li>
        }
      </ul>
    </section>
  `,
  styles: `
    section {
      margin-bottom: 1rem;
    }
    header,
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem 1rem;
    }
    header {
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--line-strong);
    }
    .buttons {
      display: inline-flex;
      align-items: center;
    }
    .sector {
      padding: 0.625rem 1rem;
      border-bottom: 1px solid var(--line);
    }
    .sector:last-child {
      border: 0;
    }
    li {
      min-height: 2.25rem;
      padding-left: 1rem;
      border-left: 2px solid var(--line);
    }
    .skills {
      padding: 0.5rem 1rem;
    }
    .skills li {
      padding: 0;
      border: 0;
    }
  `,
})
export class Structure {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly catalog = inject(CatalogStore);
  private readonly records = inject(Records);
  private readonly dialogs = inject(Dialogs);

  protected readonly tree = computed(() =>
    this.catalog.units().map((unit) => ({
      unit,
      sectors: this.catalog
        .sectors()
        .filter((sector) => sector.unitId === unit.id)
        .map((sector) => ({
          sector,
          posts: this.catalog
            .posts()
            .filter((post) => post.sectorId === sector.id)
            .map((post) => ({
              ...post,
              skills: post.requiredSkillIds
                .map((id) => this.catalog.skillById().get(id)?.name)
                .join(', '),
            })),
        })),
    })),
  );

  protected open(data: PlaceFormData): void {
    this.dialogs.open(PlaceForm, data);
  }

  protected remove(kind: CollectionName, item: { id: string; name: string }): void {
    this.records.remove(kind, item.id, item.name);
  }
}
