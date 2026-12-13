import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { registerStudentAccount, loginOperator } from './authHelper';

interface FrameProfileResult {
  readonly frameCount: number;
  readonly medianFrameMs: number;
  readonly p95FrameMs: number;
  readonly maxFrameMs: number;
  readonly estimatedFps: number;
  readonly longTasksOver50ms: number;
  readonly maxLongTaskMs: number;
}

interface ProfilerWindow extends Window {
  __longTasks?: { readonly startTime: number; readonly duration: number }[];
}

test.describe('InteractUp Nexus 3D — Runtime FPS Profiling, Session Persistence & WCAG Audit', () => {
  test('profiles real requestAnimationFrame timing and Long Tasks during scroll & Living Network interaction', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const win = window as ProfilerWindow;
      win.__longTasks = [];
      if (typeof PerformanceObserver !== 'undefined') {
        try {
          const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              win.__longTasks?.push({
                startTime: entry.startTime,
                duration: entry.duration,
              });
            }
          });
          observer.observe({ type: 'longtask', buffered: true });
        } catch {
          // Ignore unsupported observer type
        }
      }
    });

    await page.goto('/ecosystem');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    // Allow initial React/WebGL shader compile to settle before profiling interactive frames
    await page.waitForTimeout(500);

    const profilePromise = page.evaluate(async (): Promise<FrameProfileResult> => {
      const win = window as ProfilerWindow;
      const interactionStart = performance.now();
      const deltas: number[] = [];

      await new Promise<void>((resolve) => {
        let prev = performance.now();
        let frames = 0;
        const step = (now: number): void => {
          deltas.push(now - prev);
          prev = now;
          frames += 1;
          if (frames >= 90) {
            resolve();
            return;
          }
          window.requestAnimationFrame(step);
        };
        window.requestAnimationFrame(step);
      });

      const sorted = [...deltas].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const medianFrameMs = sorted[mid] ?? 16.7;
      const p95Idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
      const p95FrameMs = sorted[p95Idx] ?? medianFrameMs;
      const maxFrameMs = sorted[sorted.length - 1] ?? medianFrameMs;

      const interactionLongTasks = (win.__longTasks ?? []).filter(
        (entry) => entry.startTime >= interactionStart && entry.duration > 50,
      );
      const maxLongTaskMs = interactionLongTasks.reduce(
        (highest, entry) => Math.max(highest, entry.duration),
        0,
      );

      return {
        frameCount: deltas.length,
        medianFrameMs: Number(medianFrameMs.toFixed(2)),
        p95FrameMs: Number(p95FrameMs.toFixed(2)),
        maxFrameMs: Number(maxFrameMs.toFixed(2)),
        estimatedFps: Number((1000 / Math.max(0.1, medianFrameMs)).toFixed(1)),
        longTasksOver50ms: interactionLongTasks.length,
        maxLongTaskMs: Number(maxLongTaskMs.toFixed(2)),
      };
    });

    // Perform real scroll choreography sweep + network goal switches while rAF profiler runs
    await page.evaluate(() => {
      window.scrollTo({ top: 700, behavior: 'auto' });
    });
    await page.waitForTimeout(160);
    await page.evaluate(() => {
      window.scrollTo({ top: 1500, behavior: 'auto' });
    });
    await page.waitForTimeout(160);
    await page.getByRole('button', { name: 'Industry', exact: true }).click();
    await page.waitForTimeout(160);
    await page.getByRole('button', { name: 'Competitions', exact: true }).click();
    await page.waitForTimeout(160);
    await page.evaluate(() => {
      window.scrollTo({ top: 2400, behavior: 'auto' });
    });

    const profile = await profilePromise;
    console.log(
      `[BROWSER_FPS_PROFILE] frames=${String(profile.frameCount)} ` +
        `median_ms=${String(profile.medianFrameMs)} p95_ms=${String(profile.p95FrameMs)} ` +
        `max_ms=${String(profile.maxFrameMs)} est_fps=${String(profile.estimatedFps)} ` +
        `long_tasks_over_50ms=${String(profile.longTasksOver50ms)} ` +
        `max_long_task_ms=${String(profile.maxLongTaskMs)}`,
    );

    expect(profile.frameCount).toBeGreaterThanOrEqual(60);
    expect(profile.medianFrameMs).toBeLessThanOrEqual(16.7);
    expect(profile.longTasksOver50ms).toBe(0);
  });

  test('verifies full authenticated Student-to-Company journey across page reload with zero network demerit leakage', async ({
    page,
  }) => {
    const apiBodies: { readonly url: string; readonly status: number; readonly body: string }[] = [];
    page.on('response', (response) => {
      const url = response.url();
      if (url.includes('/api/v1/')) {
        void response
          .text()
          .then((body) => {
            apiBodies.push({ url, status: response.status(), body });
          })
          .catch(() => {
            // Ignore aborted stream bodies
          });
      }
    });

    await page.goto('/studio');
    await registerStudentAccount(page, {
      displayName: 'Diya Sharma',
      emailPrefix: 'persist',
    });

    await expect(page.getByTestId('streak-count-value')).toContainText('0 days');
    await expect(page.getByTestId('joined-circles-count')).toContainText('0 / 5 Circles Joined');

    // 1. Join Startup Launchpad circle (persisted via /students/me/circles + CSRF)
    await page.getByRole('tab', { name: /Startup Launchpad/ }).click();
    await page.getByTestId('join-circle-button').click();
    await expect(page.getByTestId('joined-circles-count')).toContainText('1 / 5 Circles Joined');

    // 2. Complete 30s Speaker Booth SSE stream -> verified streak advances 0 -> 1
    await page.getByTestId('simulated-pitch-button').click();
    await expect(page.getByTestId('booth-sse-log')).toContainText(/final summary/i, {
      timeout: 10_000,
    });
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days', {
      timeout: 10_000,
    });

    // 3. Trigger Pause-on-Loss -> preserves 1-day rung with zero reset
    await page.getByTestId('pause-on-loss-button').click();
    await expect(page.getByTestId('streak-status-badge')).toContainText(/paused · rung protected/i);
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days');

    // Ensure background mutations settle, then hard-reload /studio to prove HttpOnly session + DB persistence
    await page.waitForTimeout(300);
    await page.reload();

    await expect(page.getByTestId('hero-signed-in-bar')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('signed-in-alias')).toContainText('Diya Sharma');
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('streak-status-badge')).toContainText(/paused · rung protected/i);
    await expect(page.getByTestId('joined-circles-count')).toContainText('1 / 5 Circles Joined');

    // 4. Mint ES256 SD-JWT Passport from persisted backend vault & verify as Company
    await page.getByTestId('load-minted-token-button').click();
    await expect(page.getByTestId('recruiter-status-pill')).toContainText('Verified Authentic', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('passport-streak-claim')).toContainText('1 days');
    await expect(page.getByTestId('passport-badges-claim')).toContainText('Startup Launchpad');

    // 5. Audit EVERY captured browser API response body for 0-byte private demerit/password leakage
    expect(apiBodies.length).toBeGreaterThanOrEqual(6);
    const forbiddenFragments = [
      'private_demerit_points',
      'private_demerit_notes',
      'private_email',
      'password_hash',
      'confidential coaching note',
      'internal mentor flag',
    ];
    for (const record of apiBodies) {
      const lower = record.body.toLowerCase();
      for (const secret of forbiddenFragments) {
        expect(lower, `Leaked ${secret} in ${record.url}`).not.toContain(secret);
      }
    }
  });

  test('passes WCAG 2.1 AA Axe-core across all 4 audience tabs and open Judge Inspector Drawer in /studio', async ({
    page,
  }) => {
    await loginOperator(page, '/studio?debug=1');
    const audienceSection = page.locator('#audience-morph-section');
    const audienceTabs = [
      { name: 'Students', panelId: 'audience-panel-students' },
      { name: 'Colleges', panelId: 'audience-panel-colleges' },
      { name: 'Companies', panelId: 'audience-panel-companies' },
      { name: 'Communities', panelId: 'audience-panel-communities' },
    ] as const;

    for (const { name: tabName, panelId } of audienceTabs) {
      const tab = audienceSection.getByRole('tab', { name: tabName });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(tab).toHaveAttribute('aria-controls', panelId);

      const firstVisibleFrame = await page.evaluate((expectedPanelId) => {
        const panel = document.getElementById(expectedPanelId);
        return {
          mounted: panel !== null,
          opacity: panel !== null ? window.getComputedStyle(panel).opacity : null,
        };
      }, panelId);
      expect(firstVisibleFrame, `First visible frame on ${tabName} tab`).toEqual({
        mounted: true,
        opacity: '1',
      });

      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(audit.violations, `WCAG violation on ${tabName} tab`).toEqual([]);
    }

    // Open Judge Inspector Drawer and audit WCAG 2.1 AA
    await page.getByTestId('judge-inspector-trigger').click();
    await expect(page.getByTestId('judge-inspector-drawer')).toBeVisible();
    const drawerAudit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(drawerAudit.violations).toEqual([]);
  });
});
