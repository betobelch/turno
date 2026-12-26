import { expect, test } from '@playwright/test';
import { CONFLICTS, EMPTY, cell, drag, drop, expectAccessible, signInAs } from './apoio';

const CAIO = 'norte-operacao-01';
const LIVIA = 'norte-operacao-02';
const TUESDAY = '2027-01-19';

test('da semana vazia à troca aprovada', async ({ page }) => {
  const morning = page.getByRole('button', { name: /Pegar o turno.*Manhã/ });
  const afternoon = page.getByRole('button', { name: /Pegar o turno.*Tarde/ });
  const caioMonday = cell(page, CAIO, EMPTY);
  const caioTuesday = cell(page, CAIO, TUESDAY);

  await test.step('gestor monta a semana arrastando', async () => {
    await signInAs(page, 'Marina Teixeira');
    await page.goto(`/escala?data=${EMPTY}`);
    await drag(page, afternoon, caioMonday);
    await drop(page);
    await expect(caioMonday).toContainText('T');
  });

  await test.step('vê o conflito e a peça volta', async () => {
    await drag(page, morning, caioTuesday);
    await expect(page.locator('tn-drag-preview')).toContainText('Só 8h de descanso');
    await drop(page);
    await expect(caioTuesday.locator('tn-magnet')).toHaveCount(0);
  });

  await test.step('corrige trocando o turno', async () => {
    await drag(page, afternoon, caioTuesday);
    await drop(page);
    await expect(caioTuesday).toContainText('T');
  });

  await test.step('publica', async () => {
    await page.getByRole('button', { name: 'Publicar' }).click();
    const dialog = page.getByRole('dialog');
    await expectAccessible(page);
    await dialog.getByRole('button', { name: 'Publicar' }).click();
    await expect(page.getByText('Publicada', { exact: true })).toBeVisible();
  });

  await test.step('funcionário oferece o turno', async () => {
    await signInAs(page, 'Caio Nogueira');
    await page
      .getByRole('button', { name: 'Trocar o turno de segunda-feira, 18 de janeiro' })
      .click();
    await page.getByLabel('Oferecer a quem quiser do setor').check();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Enviar pedido' }).click();
    await expect(page.getByText('Turno oferecido ao setor.')).toBeVisible();
  });

  const request = page
    .locator('tn-swap-card')
    .filter({ hasText: 'Caio Nogueira' })
    .filter({ hasText: '18/01' });

  await test.step('colega aceita', async () => {
    await page.clock.setFixedTime(new Date('2026-12-29T10:05:00-03:00'));
    await page.goto('/sair');
    await page.getByLabel('Outro funcionário do setor').selectOption({ label: 'Lívia Prado' });
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/minha-escala/);
    await page.goto('/trocas');
    await request.getByRole('button').first().click();
    await expect(request).toContainText('aguardando o gestor');
  });

  await test.step('gestor aprova e a escala muda', async () => {
    await signInAs(page, 'Marina Teixeira');
    await page.goto('/trocas');
    await request.getByRole('button', { name: 'Aprovar' }).click();
    await expect(request).toContainText('Aprovada');
    await page.goto(`/escala?data=${EMPTY}`);
    await expect(cell(page, LIVIA, EMPTY)).toContainText('T');
    await expect(caioMonday.locator('tn-magnet')).toHaveCount(0);
    await page.goto('/historico');
    await expect(page.getByRole('main')).toContainText('Lívia Prado');
  });
});

test('semana com bloqueios não publica e leva às pendências', async ({ page }) => {
  await signInAs(page, 'Marina Teixeira');
  await page.goto(`/escala?data=${CONFLICTS}`);
  await expect(page.getByRole('button', { name: 'Pendências 6' })).toBeVisible();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByRole('dialog')).toContainText('A escala ainda não pode ser publicada');
  await page.getByRole('button', { name: 'Ver pendências' }).click();
  await page.getByRole('button', { name: /Neusa Coutinho/ }).click();
  await expect(cell(page, 'norte-operacao-10', '2027-01-12')).toBeFocused();
});

test('a escala impressa cabe em uma folha A4 deitada', async ({ page }) => {
  await signInAs(page, 'Marina Teixeira');
  await page.goto(`/relatorios/quadro?data=${CONFLICTS}`);
  await expect(page.getByRole('table')).toBeVisible();
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test('em inglês, a interface inteira muda e o idioma fica guardado', async ({ page }) => {
  await signInAs(page, 'Marina Teixeira');
  await page.evaluate(() => localStorage.setItem('turno:locale', 'en-US'));
  await page.goto(`/escala?data=${CONFLICTS}`);
  await expect(page.getByRole('button', { name: 'Publish' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
});
