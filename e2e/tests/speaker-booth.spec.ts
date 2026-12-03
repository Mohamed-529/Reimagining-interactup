import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { registerStudentAccount } from './authHelper';

test.describe('InteractUp Nexus 3D — Authenticated Orbital Circles & Live SSE Speaker Booth', () => {
  test('interacts with all 5 orbital circles via keyboard, joins a circle, and toggles 2D accessible map', async ({
    page,
  }) => {
    await page.goto('/');
    await registerStudentAccount(page, {
      displayName: 'Meera Patel',
      emailPrefix: 'circles',
    });

    const circleTablist = page.getByRole('tablist', { name: 'InteractUp 5 orbital circles' });
    await expect(circleTablist).toBeVisible();
    await expect(page.getByTestId('joined-circles-count')).toContainText('0 / 5 Circles Joined');

    const fluencyTab = page.getByRole('tab', { name: /Fluency Debates/ });
    const wellnessTab = page.getByRole('tab', { name: /Wellness Circles/ });
    const launchpadTab = page.getByRole('tab', { name: /Startup Launchpad/ });
    const nutrientsTab = page.getByRole('tab', { name: /Mind Nutrients/ });
    const immersionTab = page.getByRole('tab', { name: /University Immersion/ });

    await expect(fluencyTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('circle-detail-hud')).toContainText('482 ACTIVE PEERS');

    // Step across all 5 circles via ArrowRight keyboard navigation
    await fluencyTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(wellnessTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText(
      'Wellness & Peer Support Circles',
    );

    await page.keyboard.press('ArrowRight');
    await expect(launchpadTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText(
      'Startup Launchpad & Co-Founder Hub',
    );

    // Join Startup Launchpad (persisted via CSRF-protected /students/me/circles): 0 -> 1
    await page.getByTestId('join-circle-button').click();
    await expect(page.getByTestId('joined-circles-count')).toContainText('1 / 5 Circles Joined');

    await launchpadTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(nutrientsTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText('518 ACTIVE PEERS');

    await page.keyboard.press('ArrowRight');
    await expect(immersionTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText('640 ACTIVE PEERS');

    // Switch to 2D accessible orbital map fallback and verify zero WCAG violations
    await page.getByRole('button', { name: 'Switch to 2D Accessible Map' }).click();
    await expect(page.getByTestId('orbital-2d-fallback')).toBeVisible();

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test('runs authenticated 30s pitch SSE stream and mints DB-verified SD-JWT badge with zero WCAG violations', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });
    page.on('pageerror', (error) => {
      consoleErrors.push(error.message);
    });

    await page.goto('/');
    await registerStudentAccount(page, {
      displayName: 'Ananya Kapoor',
      emailPrefix: 'booth',
    });

    // Verify 3 realistic speaking scenarios and select Impromptu Debate Rebuttal (contains fillers)
    await expect(page.getByTestId('scenario-btn-startup-pitch')).toContainText('60s Startup Pitch');
    await expect(page.getByTestId('scenario-btn-debate-rebuttal')).toContainText(
      'Impromptu Debate Rebuttal',
    );
    await expect(page.getByTestId('scenario-btn-campus-leadership')).toContainText(
      'Campus Leadership Intro',
    );
    await page.getByTestId('scenario-btn-debate-rebuttal').click();
    await expect(page.getByTestId('booth-topic-banner')).toContainText('5-minute live defense');

    // Run 1-click Guided Practice Demo wired to live authenticated FastAPI SSE endpoint
    await page.getByTestId('simulated-pitch-button').click();

    await expect(page.getByTestId('booth-sse-log')).toContainText(/final summary/i, {
      timeout: 10_000,
    });
    await expect(page.getByTestId('booth-wpm-value')).toContainText('WPM');
    await expect(page.getByTestId('booth-clarity-value')).toContainText('%');
    await expect(page.getByTestId('booth-fillers-list')).toContainText('um');
    await expect(page.getByTestId('booth-coach-tip')).not.toContainText('Complete a speaking run');

    // Qualifying speaking run increments verified streak 0 -> 1 server-side
    await expect(page.getByTestId('streak-count-value')).toContainText('1 days', {
      timeout: 10_000,
    });

    // Save Speaker Booth badge via verified session_id into ES256 SD-JWT Growth Passport
    await page.getByTestId('mint-badge-button').click();
    await expect(page.getByTestId('booth-minted-notice')).toContainText(/verified .* badge saved/i, {
      timeout: 10_000,
    });

    // Verify Growth Passport displays saved badge while hiding private demerits
    await expect(page.getByTestId('passport-verified-badge')).toContainText(
      'Verified · Speaking Badge',
    );
    await expect(page.getByTestId('passport-badges-claim')).toContainText('Speaker Booth');
    const tokenText = await page.getByTestId('verified-sd-jwt-output').innerText();
    expect(tokenText.toLowerCase()).not.toContain('private_demerit');

    // WCAG 2.1 AA audit after live SSE & SD-JWT DOM updates
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
