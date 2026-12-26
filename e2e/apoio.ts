import AxeBuilder from '@axe-core/playwright';
import { type Page, expect } from '@playwright/test';

/** Terça-feira, 29/12/2026, 10h em São Paulo: o mesmo dia dos testes de componente. */
export const NOW = new Date('2026-12-29T10:00:00-03:00');
export const CONFLICTS = '2027-01-11';
export const EMPTY = '2027-01-18';

export async function signInAs(page: Page, name: string): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('/sair');
  await page.getByRole('button', { name }).click();
  await expect(page).not.toHaveURL(/entrar/);
}

export const cell = (page: Page, employeeId: string, date: string) =>
  page.locator(`[data-cell="${employeeId}|${date}"]`);

export async function drag(page: Page, from: ReturnType<Page['locator']>, to: typeof from) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error('Peça ou célula fora da tela');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 8, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
}

/** Solta a peça e espera ela pousar, ou voltar para o lugar de onde saiu. */
export async function drop(page: Page): Promise<void> {
  await page.mouse.up();
  await expect(page.locator('tn-drag-preview')).toHaveCount(0);
}

export async function expectAccessible(page: Page): Promise<void> {
  // Durante a carga o quadro fica esmaecido de propósito: mede depois que tudo assentou.
  await expect(page.locator('.stale')).toHaveCount(0);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.effect?.getComputedTiming().iterations === Infinity),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => [n.target, n.failureSummary]) })),
  ).toEqual([]);
}
