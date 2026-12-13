import { randomBytes } from 'node:crypto';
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
const apiPort = process.env['E2E_API_PORT'] ?? '8126';
process.env['E2E_OPERATOR_PASSWORD'] ??= randomBytes(24).toString('hex');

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
          command: `"${backendPython}" -m tests.browser_server`,
          cwd: resolve(import.meta.dirname, '../backend'),
          env: {
            ...process.env,
            ENVIRONMENT: 'test',
            ALLOW_IN_MEMORY_FALLBACK: 'false',
            TEST_MONGODB_URI: process.env['TEST_MONGODB_URI'] ?? 'mongodb://127.0.0.1:27017',
            E2E_API_PORT: apiPort,
            COOKIE_SECURE: 'false',
            COOKIE_SAMESITE: 'lax',
            ALLOWED_ORIGINS: 'http://127.0.0.1:4173,http://localhost:5173',
            PUBLIC_FRONTEND_URL: 'http://127.0.0.1:4173',
            SESSION_SECRET: randomBytes(32).toString('hex'),
            AUTH_REGISTER_RATE_LIMIT: '30/minute',
            SPEAKER_BOOTH_RATE_LIMIT: '30/minute',
          },
          url: `http://127.0.0.1:${apiPort}/api/v1/health`,
          reuseExistingServer: false,
          timeout: 60_000,
        },
        {
          command: 'npm --prefix ../frontend run preview -- --host 127.0.0.1 --port 4173',
          env: {
            ...process.env,
            VITE_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
          },
          url: 'http://127.0.0.1:4173',
          reuseExistingServer: false,
          timeout: 60_000,
        },
      ],
});
