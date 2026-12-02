import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('InteractUp Nexus 3D — Day 3 Orbital Circles & Day 4 Live SSE Speaker Booth', () => {
  test('interacts with all 5 orbital circles via keyboard, joins a circle, and toggles 2D accessible map', async ({
    page,
  }) => {
    await page.goto('/?student=stu_pw_circles');

    const circleTablist = page.getByRole('tablist', { name: 'InteractUp 5 orbital circles' });
    await expect(circleTablist).toBeVisible();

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
    await expect(page.getByTestId('circle-detail-hud')).toContainText('Wellness & Peer Support Circles');

    await page.keyboard.press('ArrowRight');
    await expect(launchpadTab).toBeFocused();
    await expect(page.getByTestId('circle-detail-hud')).toContainText(
      'Startup Launchpad & Co-Founder Hub',
    );

    // Join Startup Launchpad and confirm joined count increments from 1 -> 2
    await page.getByTestId('join-circle-button').click();
    await expect(page.getByTestId('joined-circles-count')).toContainText('2 / 5 Circles Joined');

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

  test('runs simulated 30s pitch SSE stream and mints verifiable SD-JWT badge with zero WCAG violations', async ({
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

    await page.goto('/?student=stu_pw_booth');

    // Shuffle topic to the Gen-Z debate prompt (which contains intentional fillers to verify detection)
    await page.getByTestId('shuffle-topic-button').click();
    await page.getByTestId('shuffle-topic-button').click();
    await expect(page.getByTestId('booth-topic-banner')).toContainText('5-minute live defense');

    // Run 1-click Simulated Pitch Demo wired to real FastAPI SSE endpoint
    await page.getByTestId('simulated-pitch-button').click();

    await expect(page.getByTestId('booth-sse-log')).toContainText('final_summary', {
      timeout: 10_000,
    });
    await expect(page.getByTestId('booth-wpm-value')).toContainText('WPM');
    await expect(page.getByTestId('booth-clarity-value')).toContainText('%');
    await expect(page.getByTestId('booth-fillers-list')).toContainText('um');
    await expect(page.getByTestId('booth-coach-tip')).not.toContainText('Awaiting SSE');

    // Mint Speaker Booth badge directly into ES256 SD-JWT Growth Passport
    await page.getByTestId('mint-badge-button').click();
    await expect(page.getByTestId('booth-minted-notice')).toContainText('ES256-verified', {
      timeout: 10_000,
    });

    // Verify PassportInspector displays minted badge while hiding private demerits
    await expect(page.getByTestId('passport-verified-badge')).toContainText(
      'ES256 · SPEAKER BOOTH MINTED',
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
