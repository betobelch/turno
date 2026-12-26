import { Injectable, inject, signal } from '@angular/core';
import { Clock } from '../clock';
import { type DatabaseStore, MockBackend } from './mock-backend';
import type { Database } from './seed';

const DB_KEY = 'turno:db:v2';
const SETTINGS_KEY = 'turno:simulacao';

export interface SimulationSettings {
  latencyMs: number;
  /** Chance de cada requisição falhar, de 0 a 1. */
  errorRate: number;
}

/** Guarda o banco no navegador e avisa quando outra aba grava. */
class BrowserStore implements DatabaseStore {
  private cache: Database | null = null;

  constructor() {
    addEventListener('storage', (event) => {
      if (event.key === DB_KEY) this.cache = null;
    });
  }

  load(): Database | null {
    if (!this.cache) {
      try {
        this.cache = JSON.parse(localStorage.getItem(DB_KEY) ?? 'null') as Database | null;
      } catch {
        this.cache = null;
      }
    }
    return this.cache && structuredClone(this.cache);
  }

  save(database: Database): void {
    this.cache = database;
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(database));
    } catch {
      // Sem espaço ou em modo privado, os dados valem só até recarregar a página.
    }
  }
}

@Injectable({ providedIn: 'root' })
export class Simulation {
  private readonly clock = inject(Clock);
  readonly backend = new MockBackend(new BrowserStore(), () => this.clock.now());

  private readonly state = signal<SimulationSettings>(readSettings());
  readonly settings = this.state.asReadonly();

  configure(settings: SimulationSettings): void {
    this.state.set(settings);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }
}

function readSettings(): SimulationSettings {
  const defaults: SimulationSettings = { latencyMs: 250, errorRate: 0 };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return defaults;
  }
}
