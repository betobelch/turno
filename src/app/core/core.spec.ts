import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom, toArray, takeUntil, Subject } from 'rxjs';
import { providers, signIn } from '../../testing/setup';
import { Api } from './api/api';
import { allow, signedIn } from './auth/guards';
import { Session } from './auth/session';
import { I18n } from './i18n/i18n';
import { en } from './i18n/en';
import { pt } from './i18n/pt';
import { whileVisible } from './polling';

@Component({ selector: 'tn-blank', template: '' })
class Blank {}

describe('guards', () => {
  const routes = [
    { path: 'entrar', component: Blank },
    { path: 'escala', component: Blank, canActivate: [signedIn] },
    { path: 'minha-escala', component: Blank },
    { path: 'regras', component: Blank, canActivate: [signedIn, allow('admin')] },
  ];

  it('manda para a entrada quem não tem sessão', async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: providers(routes) });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/escala');
    expect(router.url).toBe('/entrar');
  });

  it('devolve cada perfil à própria tela inicial', async () => {
    TestBed.configureTestingModule({ providers: providers(routes) });
    const router = TestBed.inject(Router);
    await signIn('norte-operacao-01');
    await router.navigateByUrl('/regras');
    expect(router.url).toBe('/minha-escala');
    await signIn('admin');
    await router.navigateByUrl('/regras');
    expect(router.url).toBe('/regras');
  });
});

it('sessão inválida é encerrada quando a API recusa', async () => {
  TestBed.configureTestingModule({
    providers: providers([{ path: 'entrar', component: Blank }]),
  });
  await signIn('admin');
  const session = TestBed.inject(Session);
  const user = session.user();
  const token = 'demo.expirado';
  if (user) session.start({ token, refreshToken: token, expiresIn: 900, user });
  await expect(firstValueFrom(TestBed.inject(Api).swaps())).rejects.toBeTruthy();
  expect(session.user()).toBeNull();
});

describe('idiomas', () => {
  it('têm as mesmas chaves e os mesmos parâmetros', () => {
    const params = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    expect(Object.keys(en).sort()).toEqual(Object.keys(pt).sort());
    for (const key of Object.keys(pt) as (keyof typeof pt)[]) {
      expect(params(en[key]), key).toEqual(params(pt[key]));
    }
  });

  it('formata datas e horas pela localidade, sem mudar o dia', async () => {
    const i18n = TestBed.inject(I18n);
    expect(i18n.date('2027-01-01', 'full')).toBe('sexta-feira, 1 de janeiro');
    expect(i18n.plural('needs.people', 1)).toBe('1 pessoa');
    await i18n.use('en-US');
    expect(i18n.date('2027-01-01', 'full')).toBe('Friday, January 1');
    expect(i18n.time('14:00')).toBe('2:00 PM');
    expect(document.documentElement.lang).toBe('en-US');
    await i18n.use('pt-BR');
  });
});

it('a atualização periódica para com a aba escondida e volta na hora', async () => {
  vi.useFakeTimers();
  const page = new EventTarget() as Document & { visibilityState: string };
  const show = (state: string) => {
    Object.defineProperty(page, 'visibilityState', { value: state, configurable: true });
    page.dispatchEvent(new Event('visibilitychange'));
  };
  show('visible');
  const stop = new Subject<void>();
  const ticks = firstValueFrom(whileVisible(1000, page).pipe(takeUntil(stop), toArray()));
  vi.advanceTimersByTime(2100);
  show('hidden');
  vi.advanceTimersByTime(10_000);
  show('visible');
  vi.advanceTimersByTime(10);
  stop.next();
  vi.useRealTimers();
  // Três com a aba visível e uma na volta; nenhuma durante os dez segundos escondida.
  expect(await ticks).toHaveLength(4);
});
