import { type Browser, type Page, expect, test } from '@playwright/test';
import { cell, drag, drop, expectAccessible } from './apoio';

/**
 * O front-end com a Turno API de verdade, no perfil demo. Só roda com E2E_SERVIDOR=1, sobre o
 * build de `npm run build:api` e uma API recém-carregada em http://localhost:8080.
 */
test.skip(!process.env['E2E_SERVIDOR'], 'precisa da Turno API no ar');

const PASSWORD = 'turno-demo';
const CAIO = 'norte-operacao-01';
const LIVIA = 'norte-operacao-02';

/** Segunda-feira da semana de hoje mais `weeks` semanas. */
function monday(weeks: number, days = 0): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + weeks * 7 + days);
  return date.toISOString().slice(0, 10);
}

async function enter(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function openAs(browser: Browser, email: string, path: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await enter(page, email);
  await expect(page).not.toHaveURL(/entrar/);
  await page.goto(path);
  return page;
}

test('senha errada explica, e a entrada é acessível', async ({ page }) => {
  await enter(page, 'admin@turno.example', 'errada');
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos.');
  await expectAccessible(page);
});

test('o token vencido é renovado sem a pessoa perceber', async ({ browser }) => {
  const page = await openAs(browser, 'admin@turno.example', '/escala');
  await expect(cell(page, CAIO, monday(0))).toBeVisible();
  await page.evaluate(() => {
    const key = 'turno:sessao:v2';
    const session = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    sessionStorage.setItem(key, JSON.stringify({ ...session, token: 'vencido' }));
  });
  const renewed = page.waitForResponse((r) => r.url().endsWith('/auth/refresh') && r.ok());
  await page.reload();
  await renewed;
  await expect(cell(page, CAIO, monday(0))).toBeVisible();
});

test('a gestora de dois setores vê os dois', async ({ browser }) => {
  const page = await openAs(browser, 'gestora.sul@turno.example', '/escala');
  await expect(cell(page, 'sul-operacao-01', monday(0))).toBeVisible();
  await expect(cell(page, 'sul-manutencao-01', monday(0))).toBeVisible();
  await expect(page.getByLabel('Setor')).toBeVisible();
});

test('o servidor valida durante o arraste e avisa quem chegou depois', async ({ browser }) => {
  const board = `/escala?data=${monday(3)}`;
  const manager = await openAs(browser, 'gestora.norte@turno.example', board);
  const admin = await openAs(browser, 'admin@turno.example', board);
  const morning = (page: Page) => page.getByRole('button', { name: /Pegar o turno.*Manhã/ });
  const afternoon = manager.getByRole('button', { name: /Pegar o turno.*Tarde/ });
  await expect(cell(admin, LIVIA, monday(3))).toBeVisible();

  const caioMonday = cell(manager, CAIO, monday(3));
  const saved = manager.waitForResponse((r) => r.url().endsWith('/schedule/changes'));
  await drag(manager, afternoon, caioMonday);
  await drop(manager);
  expect((await saved).status()).toBe(200);
  await expect(caioMonday).toContainText('T');

  // A manhã seguinte deixaria 8 horas de descanso.
  const answer = manager.waitForResponse((r) => r.url().endsWith('/schedule/validate'));
  await drag(manager, morning(manager), cell(manager, CAIO, monday(3, 1)));
  expect((await (await answer).json()).allowed).toBe(false);
  await expect(manager.locator('tn-drag-preview')).toContainText('Só 8h de descanso');
  await drop(manager);
  await expect(cell(manager, CAIO, monday(3, 1)).locator('tn-magnet')).toHaveCount(0);

  // O administrador ainda vê a semana vazia que abriu antes.
  await drag(admin, morning(admin), cell(admin, LIVIA, monday(3)));
  await drop(admin);
  await expect(admin.getByText(/Marina Teixeira alterou a semana/)).toBeVisible();
  await expect(cell(admin, CAIO, monday(3))).toContainText('T');
  await expect(cell(admin, LIVIA, monday(3)).locator('tn-magnet')).toHaveCount(0);
});

test('todas as telas abrem com os dados do servidor', async ({ browser }) => {
  const page = await openAs(browser, 'admin@turno.example', '/painel');
  const failures: string[] = [];
  page.on('response', (r) => r.status() >= 400 && failures.push(`${r.status()} ${r.url()}`));
  page.on('pageerror', (error) => failures.push(error.message));
  for (const path of ['painel', 'trocas', 'cadastros', 'regras', 'relatorios', 'historico']) {
    await page.goto(`/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  const caio = await openAs(browser, 'caio.nogueira@turno.example', '/minha-escala');
  await expect(caio.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(caio.getByRole('button', { name: /Trocar o turno/ }).first()).toBeVisible();
  expect(failures).toEqual([]);
});
