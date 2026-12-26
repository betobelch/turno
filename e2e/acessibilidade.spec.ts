import { expect, test } from '@playwright/test';
import { CONFLICTS, expectAccessible, signInAs } from './apoio';

const pages: [string, string, string][] = [
  ['quadro da semana', 'Marina Teixeira', `/escala?data=${CONFLICTS}`],
  ['quadro do mês', 'Otávio Lemos', `/escala?data=${CONFLICTS}&visao=mes`],
  ['trocas do gestor', 'Marina Teixeira', '/trocas'],
  ['minha escala', 'Caio Nogueira', '/minha-escala'],
  ['painel do dia', 'Otávio Lemos', '/painel'],
  ['relatórios', 'Marina Teixeira', '/relatorios'],
  ['quadro para impressão', 'Marina Teixeira', '/relatorios/quadro'],
  ['funcionários', 'Otávio Lemos', '/cadastros'],
  ['estrutura', 'Otávio Lemos', '/cadastros/estrutura'],
  ['turnos', 'Otávio Lemos', '/cadastros/turnos'],
  ['cobertura', 'Otávio Lemos', '/cadastros/cobertura'],
  ['regras', 'Otávio Lemos', '/regras'],
  ['histórico', 'Otávio Lemos', '/historico'],
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme === 'light' ? 'tema claro' : 'tema escuro', () => {
    test.use({ colorScheme });

    test('entrada', async ({ page }) => {
      await page.goto('/entrar');
      await expect(page.getByRole('button', { name: 'Marina Teixeira' })).toBeVisible();
      await expectAccessible(page);
    });

    for (const [name, person, url] of pages) {
      test(name, async ({ page }) => {
        await signInAs(page, person);
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('tn-load-state')).toHaveCount(0);
        await expectAccessible(page);
      });
    }
  });
}

test('no celular nenhuma tela rola para o lado', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signInAs(page, 'Otávio Lemos');
  for (const url of [
    '/escala',
    '/painel',
    '/trocas',
    '/cadastros',
    '/regras',
    '/relatorios',
    '/historico',
  ]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('tn-load-state')).toHaveCount(0);
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra, url).toBeLessThanOrEqual(0);
  }
});
