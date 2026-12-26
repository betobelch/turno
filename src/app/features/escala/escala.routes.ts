import { CanDeactivateFn, Routes } from '@angular/router';
import { Board } from './board';

// O quadro é nulo se a pessoa sai antes de os cadastros carregarem.
const savedBeforeLeaving: CanDeactivateFn<Board | null> = (board) => board?.canLeave() ?? true;

export default [
  { path: '', component: Board, canDeactivate: [savedBeforeLeaving] },
] satisfies Routes;
