import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
} from '@angular/router';
import { routes } from './app.routes';
import {
  authInterceptor,
  errorInterceptor,
  loadingInterceptor,
  mockApiInterceptor,
} from './core/http/interceptors';
import { I18n } from './core/i18n/i18n';
import { Theme } from './core/theme';
import { LocalizedTitleStrategy } from './core/title-strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    ),
    provideHttpClient(
      withInterceptors([
        loadingInterceptor,
        errorInterceptor,
        authInterceptor,
        // O último responde no lugar do servidor. Sem ele, /api vai para a rede.
        mockApiInterceptor,
      ]),
    ),
    { provide: TitleStrategy, useClass: LocalizedTitleStrategy },
    provideAppInitializer(() => {
      inject(Theme).restore();
      return inject(I18n).restore();
    }),
  ],
};
