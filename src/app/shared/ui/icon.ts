import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ICONS, IconName } from './icons';

/** Ícone decorativo. O texto que o acompanha é sempre responsabilidade de quem usa. */
@Component({
  selector: 'tn-icon',
  template: `<svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    [innerHTML]="body()"
  ></svg>`,
  host: { 'aria-hidden': 'true', '[style.font-size.px]': 'size()' },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    svg {
      width: 1em;
      height: 1em;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(18);

  private readonly sanitizer = inject(DomSanitizer);
  // Seguro: o conteúdo vem do arquivo gerado, nunca de dados.
  protected readonly body = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(ICONS[this.name()]),
  );
}
