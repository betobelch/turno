import { Injectable } from '@angular/core';
import { wallClock } from '../domain/time';

/** Única fonte de "agora" do app, para os testes poderem fixar a data. */
@Injectable({ providedIn: 'root' })
export class Clock {
  now(): Date {
    return new Date();
  }

  wall() {
    return wallClock(this.now());
  }

  today(): string {
    return this.wall().date;
  }
}
