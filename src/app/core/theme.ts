import { DOCUMENT, Injectable, inject, signal } from '@angular/core';

const KEY = 'turno:tema';
type ThemeName = 'light' | 'dark';

/** Segue o sistema até a pessoa escolher um tema. */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly state = signal<ThemeName>(
    matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );
  readonly name = this.state.asReadonly();

  restore(): void {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') this.apply(saved);
  }

  toggle(): void {
    const next = this.state() === 'dark' ? 'light' : 'dark';
    this.apply(next);
    localStorage.setItem(KEY, next);
  }

  private apply(name: ThemeName): void {
    this.state.set(name);
    this.root.dataset['theme'] = name;
  }
}
