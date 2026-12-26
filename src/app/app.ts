import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastOutlet } from './shared/ui/toasts';

@Component({
  selector: 'tn-root',
  imports: [RouterOutlet, ToastOutlet],
  template: `<router-outlet /><tn-toasts />`,
})
export class App {}
