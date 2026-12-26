import { defineConfig, devices } from '@playwright/test';

/** Roda contra o build de produção. PW_CHANNEL=msedge usa o Edge já instalado. */
const channel = process.env['PW_CHANNEL'];
const port = 4310;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  workers: process.env['CI'] ? 2 : 4,
  timeout: 45_000,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    baseURL: `http://localhost:${port}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'on-first-retry',
    ...(channel ? { channel } : {}),
  },
  webServer: {
    command: `node tools/servir.mjs ${port}`,
    port,
    reuseExistingServer: !process.env['CI'],
  },
});
