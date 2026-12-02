import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

function resolveBackendPython(): string {
  const winVenv = resolve(import.meta.dirname, '../backend/.venv/Scripts/python.exe');
  if (existsSync(winVenv)) {
    return winVenv;
  }
  const unixVenv = resolve(import.meta.dirname, '../backend/.venv/bin/python');
  if (existsSync(unixVenv)) {
    return unixVenv;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

const backendPython = resolveBackendPython();
const apiPort = process.env['E2E_API_PORT'] ?? '8000';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env['E2E_SKIP_WEBSERVER']
    ? undefined
    : [
        {
          command: `"${backendPython}" -m uvicorn app.main:app --host 127.0.0.1 --port ${apiPort}`,
          cwd: resolve(import.meta.dirname, '../backend'),
          url: `http://127.0.0.1:${apiPort}/api/v1/health`,
          reuseExistingServer: !process.env['CI'],
          timeout: 60_000,
        },
        {
          command: 'npm --prefix ../frontend run preview -- --host 127.0.0.1 --port 4173',
          env: {
            ...process.env,
            VITE_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
          },
          url: 'http://127.0.0.1:4173',
          reuseExistingServer: !process.env['CI'],
          timeout: 60_000,
        },
      ],
});
