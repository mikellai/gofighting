import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e', timeout: 90_000, fullyParallel: true, workers: 3, reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5173', viewport: { width: 960, height: 540 }, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } },
  webServer: { command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort', url: 'http://127.0.0.1:5173', reuseExistingServer: true },
});
